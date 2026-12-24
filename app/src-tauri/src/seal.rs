//! Files only this Windows account can read (DPAPI). The clipboard history is
//! always sealed. Notes, reminders, links, the shelf's list and screen time are
//! sealed in the Microsoft Store flavour, whose policy 10.5.4 asks for it and
//! whose files Windows removes with the app. In the direct flavour they stay
//! plain, because they are kept after an uninstall for the person to read.

use windows::Win32::Foundation::HLOCAL;
use windows::Win32::Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB};

const MARK: &[u8] = b"DUIS1\0";

/// Seal (`on`) or open bytes for this Windows account.
pub fn protect(bytes: &[u8], on: bool) -> Option<Vec<u8>> {
    let input = CRYPT_INTEGER_BLOB { cbData: bytes.len() as u32, pbData: bytes.as_ptr() as *mut u8 };
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if on {
            CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
        } else {
            CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
        }
        .ok()?;
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = windows::Win32::Foundation::LocalFree(Some(HLOCAL(out.pbData as *mut _)));
        Some(v)
    }
}

/// What goes to disk for the person's own text.
pub fn wrap(plain: &[u8]) -> Option<Vec<u8>> {
    wrap_as(plain, cfg!(feature = "store"))
}

/// Sealed in every flavour: for what goes with the app at an uninstall.
pub fn always(plain: &[u8]) -> Option<Vec<u8>> {
    wrap_as(plain, true)
}

fn wrap_as(plain: &[u8], sealed: bool) -> Option<Vec<u8>> {
    if sealed { protect(plain, true).map(|b| [MARK, &b].concat()) } else { Some(plain.to_vec()) }
}

/// What was on disk, sealed or plain.
pub fn unwrap(stored: Vec<u8>) -> Option<Vec<u8>> {
    match stored.strip_prefix(MARK) {
        Some(b) => protect(b, false),
        None => Some(stored),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sealed_and_plain_files_both_open() {
        let text = b"buy milk".to_vec();
        let sealed = wrap_as(&text, true).unwrap();
        assert!(sealed.starts_with(MARK) && !sealed.windows(4).any(|w| w == b"milk"));
        assert_eq!(unwrap(sealed.clone()).unwrap(), text);
        assert_eq!(unwrap(wrap_as(&text, false).unwrap()).unwrap(), text);
        // Damaged: no text rather than a wrong one.
        let mut bad = sealed;
        *bad.last_mut().unwrap() ^= 1;
        assert!(unwrap(bad).is_none());
    }
}
