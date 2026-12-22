//! One small HTTPS GET through Windows' own WinHTTP, for the update check and
//! the weather page (both opt-in or switchable). It sends no cookie, no
//! identifier and nothing about this PC beyond what any request carries.

/// An answer, with what its headers say about keeping it.
pub struct Reply {
    pub status: u32,
    pub body: String,
    /// Seconds until it is out of date ("Expires"), 0 if it does not say.
    pub fresh_for: u64,
    /// "Last-Modified", to send back as "If-Modified-Since".
    pub modified: Option<String>,
}

pub fn get(host: &str, path: &str, headers: &str, most: usize) -> Option<(u32, String)> {
    ask("ui-system", host, path, headers, most).map(|r| (r.status, r.body))
}

/// `agent` is the name we go by; `most` the longest answer taken, in bytes.
pub fn ask(agent: &str, host: &str, path: &str, headers: &str, most: usize) -> Option<Reply> {
    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Win32::Networking::WinHttp::*;
    struct H(*mut core::ffi::c_void);
    impl Drop for H {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    let _ = WinHttpCloseHandle(self.0);
                }
            }
        }
    }
    unsafe {
        let session = H(WinHttpOpen(&HSTRING::from(agent), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, PCWSTR::null(), PCWSTR::null(), 0));
        if session.0.is_null() {
            return None;
        }
        let _ = WinHttpSetTimeouts(session.0, 10_000, 10_000, 10_000, 10_000);
        let conn = H(WinHttpConnect(session.0, &HSTRING::from(host), INTERNET_DEFAULT_HTTPS_PORT, 0));
        if conn.0.is_null() {
            return None;
        }
        let req = H(WinHttpOpenRequest(conn.0, w!("GET"), &HSTRING::from(path), PCWSTR::null(), PCWSTR::null(), std::ptr::null(), WINHTTP_FLAG_SECURE));
        if req.0.is_null() {
            return None;
        }
        // Packed on the way, unpacked by Windows.
        let packed = (WINHTTP_DECOMPRESSION_FLAG_GZIP | WINHTTP_DECOMPRESSION_FLAG_DEFLATE).to_ne_bytes();
        let _ = WinHttpSetOption(Some(req.0), WINHTTP_OPTION_DECOMPRESSION, Some(&packed));
        let headers: Vec<u16> = headers.encode_utf16().collect();
        WinHttpSendRequest(req.0, if headers.is_empty() { None } else { Some(&headers) }, None, 0, 0, 0).ok()?;
        WinHttpReceiveResponse(req.0, std::ptr::null_mut()).ok()?;
        let (mut status, mut len) = (0u32, 4u32);
        WinHttpQueryHeaders(req.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, PCWSTR::null(), Some(&mut status as *mut u32 as *mut _), &mut len, std::ptr::null_mut()).ok()?;
        let (fresh_for, modified) = (fresh_for(req.0), header(req.0, WINHTTP_QUERY_LAST_MODIFIED));
        let mut body = Vec::new();
        loop {
            let mut avail = 0u32;
            WinHttpQueryDataAvailable(req.0, &mut avail).ok()?;
            if avail == 0 {
                break;
            }
            let mut buf = vec![0u8; avail as usize];
            let mut read = 0u32;
            WinHttpReadData(req.0, buf.as_mut_ptr() as *mut _, avail, &mut read).ok()?;
            body.extend_from_slice(&buf[..read as usize]);
            if read == 0 || body.len() > most {
                break;
            }
        }
        (body.len() <= most).then(|| Reply { status, body: String::from_utf8_lossy(&body).into_owned(), fresh_for, modified })
    }
}

/// One header of the answer, as text.
unsafe fn header(req: *mut core::ffi::c_void, what: u32) -> Option<String> {
    use windows::Win32::Networking::WinHttp::WinHttpQueryHeaders;
    let mut buf = [0u16; 128];
    let mut len = size_of_val(&buf) as u32;
    unsafe { WinHttpQueryHeaders(req, what, windows::core::PCWSTR::null(), Some(buf.as_mut_ptr() as *mut _), &mut len, std::ptr::null_mut()) }.ok()?;
    String::from_utf16(&buf[..(len as usize / 2).min(buf.len())]).ok()
}

/// Seconds from now until the answer's "Expires".
unsafe fn fresh_for(req: *mut core::ffi::c_void) -> u64 {
    use windows::Win32::Foundation::{FILETIME, SYSTEMTIME};
    use windows::Win32::Networking::WinHttp::{WINHTTP_QUERY_EXPIRES, WINHTTP_QUERY_FLAG_SYSTEMTIME, WinHttpQueryHeaders};
    use windows::Win32::System::{SystemInformation::GetSystemTimeAsFileTime, Time::SystemTimeToFileTime};
    let ticks = |f: FILETIME| ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64;
    let mut at = SYSTEMTIME::default();
    let mut len = size_of::<SYSTEMTIME>() as u32;
    let mut end = FILETIME::default();
    unsafe {
        let got = WinHttpQueryHeaders(req, WINHTTP_QUERY_EXPIRES | WINHTTP_QUERY_FLAG_SYSTEMTIME, windows::core::PCWSTR::null(), Some(&mut at as *mut _ as *mut _), &mut len, std::ptr::null_mut());
        if got.is_err() || SystemTimeToFileTime(&at, &mut end).is_err() {
            return 0;
        }
        ticks(end).saturating_sub(ticks(GetSystemTimeAsFileTime())) / 10_000_000
    }
}
