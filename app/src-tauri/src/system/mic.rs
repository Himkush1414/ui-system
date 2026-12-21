//! The microphone's own mute switch (the default recording device), the same
//! one Windows' sound settings show. Asked for when the Tools page opens;
//! nothing is ever recorded.

use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eCapture, eConsole, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};

fn volume() -> windows::core::Result<IAudioEndpointVolume> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        all.GetDefaultAudioEndpoint(eCapture, eConsole)?.Activate(CLSCTX_ALL, None)
    }
}

/// Muted? None: there is no microphone.
#[tauri::command]
pub async fn mic_state() -> Option<bool> {
    tauri::async_runtime::spawn_blocking(|| volume().and_then(|v| unsafe { v.GetMute() }).ok().map(|m| m.as_bool())).await.ok().flatten()
}

#[tauri::command]
pub async fn mic_mute(on: bool) -> Result<bool, String> {
    if super::actions::dry() {
        return Ok(on);
    }
    tauri::async_runtime::spawn_blocking(move || {
        let v = volume()?;
        unsafe {
            v.SetMute(on, std::ptr::null())?;
            v.GetMute().map(|m| m.as_bool())
        }
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|_| "No microphone was found.".to_string())
}
