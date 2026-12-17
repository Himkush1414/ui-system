//! Now Playing for the Controls panel: the current Windows media session's
//! title, artist and play state (asked only when the panel opens or after a
//! button press; nothing runs in the background). The buttons send the standard
//! media keys, so they work with any player.

use serde::Serialize;
use windows::Media::Control::{GlobalSystemMediaTransportControlsSessionManager as Manager, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status};
use windows::Win32::UI::Input::KeyboardAndMouse::{VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK};

#[derive(Serialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MediaState {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub playing: bool,
    /// The app playing (its AppUserModelID), for its icon.
    pub app: Option<String>,
}

fn query() -> windows::core::Result<MediaState> {
    let mgr = Manager::RequestAsync()?.join()?;
    let Ok(s) = mgr.GetCurrentSession() else { return Ok(MediaState::default()) };
    let props = s.TryGetMediaPropertiesAsync()?.join()?;
    let nonempty = |h: windows::core::HSTRING| Some(h.to_string_lossy()).filter(|s| !s.trim().is_empty());
    let playing = s.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).map(|st| st == Status::Playing).unwrap_or(false);
    Ok(MediaState {
        title: props.Title().ok().and_then(nonempty),
        artist: props.Artist().ok().and_then(nonempty),
        playing,
        app: s.SourceAppUserModelId().ok().and_then(nonempty),
    })
}

#[tauri::command]
pub async fn media_state() -> MediaState {
    tauri::async_runtime::spawn_blocking(|| query().unwrap_or_default()).await.unwrap_or_default()
}

/// "play-pause" | "next" | "previous"
#[tauri::command]
pub async fn media_key(key: String) -> Result<MediaState, String> {
    let vk = match key.as_str() {
        "play-pause" => VK_MEDIA_PLAY_PAUSE,
        "next" => VK_MEDIA_NEXT_TRACK,
        "previous" => VK_MEDIA_PREV_TRACK,
        _ => return Err("unknown media key".into()),
    };
    super::actions::chord(&[vk]);
    // Give the player a moment to change state, then report it.
    tokio_sleep(250).await;
    Ok(media_state().await)
}

async fn tokio_sleep(ms: u64) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(std::time::Duration::from_millis(ms))).await;
}
