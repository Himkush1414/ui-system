//! Now Playing: the current Windows media session (any player or browser tab
//! that shows up in Windows' own volume flyout).
//!
//! The Controls panel asks once when it opens (`media_state`) and its buttons
//! send the standard media keys. While the notch is on, `watch` listens to
//! Windows' own events instead (no polling) and sends `media-changed`, with the
//! picture and the position, and `media_do` talks to the very session shown.
//! With several players the person may pick one (`media_choose`).
//! Nothing is stored or logged.

use serde::Serialize;
use std::sync::{Mutex, OnceLock};
use windows::Foundation::TypedEventHandler;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Media::MediaPlaybackAutoRepeatMode;
use windows::Win32::UI::Input::KeyboardAndMouse::{VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK};

#[derive(Serialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaState {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub playing: bool,
    /// The app playing (its AppUserModelID), for its icon.
    pub app: Option<String>,
    /// The song's picture as a data URL (only while the notch watches).
    pub art: Option<String>,
    /// Where the song was, in ms, at the moment `at` (Unix ms), and its length
    /// (0: unknown, a live stream).
    pub position: i64,
    pub duration: i64,
    pub at: i64,
    pub can_next: bool,
    pub can_previous: bool,
    pub can_seek: bool,
    /// How fast it plays (1 = as recorded).
    pub rate: f64,
    /// None: this player does not say.
    pub shuffle: Option<bool>,
    pub can_shuffle: bool,
    /// "none", "track" or "list".
    pub repeat: Option<&'static str>,
    pub can_repeat: bool,
    /// Every player there is (only while the notch watches), and which of them
    /// this is.
    pub players: Vec<Player>,
    pub player: u32,
}

#[derive(Serialize, Default, Clone, Debug, PartialEq)]
pub struct Player {
    pub id: u32,
    pub app: Option<String>,
    pub playing: bool,
}

/// Which player is shown: the picked one as long as it is there, else the one
/// Windows calls current if it plays, else any that plays, else the current.
/// A pick ends when something else starts while the picked one is silent.
fn choose(players: &[Player], current: Option<u32>, picked: &mut Option<u32>, was: &[Player]) -> Option<u32> {
    let plays = |id: u32| players.iter().any(|p| p.id == id && p.playing);
    if let Some(id) = *picked {
        let started = players.iter().any(|p| p.id != id && p.playing && !was.iter().any(|w| w.id == p.id && w.playing));
        if players.iter().any(|p| p.id == id) && (plays(id) || !started) {
            return Some(id);
        }
        *picked = None;
    }
    match current {
        Some(c) if plays(c) => Some(c),
        _ => players.iter().find(|p| p.playing).map(|p| p.id).or(current).or(players.first().map(|p| p.id)),
    }
}

/// Bigger pictures than this are left out.
const MAX_ART: u64 = 3 * 1024 * 1024;
const TICKS_PER_MS: i64 = 10_000;
/// 100 ns ticks between 1601 and 1970.
const EPOCH_TICKS: i64 = 116_444_736_000_000_000;

/// The session that is playing; else the one Windows calls current.
fn pick(mgr: &Manager) -> Option<Session> {
    let current = mgr.GetCurrentSession().ok();
    if current.as_ref().is_some_and(is_playing) {
        return current;
    }
    let all: Vec<Session> = mgr.GetSessions().ok()?.into_iter().collect();
    all.into_iter().find(is_playing).or(current)
}

fn is_playing(s: &Session) -> bool {
    s.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).is_ok_and(|st| st == Status::Playing)
}

fn describe(s: &Session, with_art: bool) -> windows::core::Result<MediaState> {
    let props = s.TryGetMediaPropertiesAsync()?.join()?;
    let text = |h: windows::core::HSTRING| Some(h.to_string_lossy()).filter(|s| !s.trim().is_empty());
    let mut m = MediaState {
        title: props.Title().ok().and_then(text),
        artist: props.Artist().ok().and_then(text),
        playing: is_playing(s),
        app: s.SourceAppUserModelId().ok().and_then(text),
        ..Default::default()
    };
    if let Ok(c) = s.GetPlaybackInfo().and_then(|i| i.Controls()) {
        m.can_next = c.IsNextEnabled().unwrap_or(false);
        m.can_previous = c.IsPreviousEnabled().unwrap_or(false);
        m.can_seek = c.IsPlaybackPositionEnabled().unwrap_or(false);
    }
    m.rate = 1.0;
    if let Ok(i) = s.GetPlaybackInfo() {
        if let Ok(r) = i.PlaybackRate().and_then(|r| r.Value()) && r > 0.0 {
            m.rate = r;
        }
        m.shuffle = i.IsShuffleActive().and_then(|v| v.Value()).ok();
        m.repeat = i.AutoRepeatMode().and_then(|v| v.Value()).ok().map(|r| match r {
            MediaPlaybackAutoRepeatMode::Track => "track",
            MediaPlaybackAutoRepeatMode::List => "list",
            _ => "none",
        });
        if let Ok(c) = i.Controls() {
            m.can_shuffle = c.IsShuffleEnabled().unwrap_or(false);
            m.can_repeat = c.IsRepeatEnabled().unwrap_or(false);
        }
    }
    if let Ok(t) = s.GetTimelineProperties() {
        let ms = |v: windows::core::Result<windows::Foundation::TimeSpan>| v.map(|t| t.duration / TICKS_PER_MS).unwrap_or(0);
        let start = ms(t.StartTime());
        m.duration = (ms(t.EndTime()) - start).max(0);
        m.position = (ms(t.Position()) - start).clamp(0, m.duration.max(0));
        m.at = t.LastUpdatedTime().map(|d| (d.universal_time - EPOCH_TICKS) / TICKS_PER_MS).unwrap_or(0).max(0);
    }
    if with_art {
        m.art = props.Thumbnail().ok().and_then(|r| art(&r).ok().flatten());
    }
    Ok(m)
}

fn art(r: &windows::Storage::Streams::IRandomAccessStreamReference) -> windows::core::Result<Option<String>> {
    use base64::Engine;
    let stream = r.OpenReadAsync()?.join()?;
    let size = stream.Size()?;
    let kind = stream.ContentType()?.to_string_lossy();
    if size == 0 || size > MAX_ART || !kind.starts_with("image/") || !kind.bytes().all(|b| b.is_ascii_alphanumeric() || b"/+-.".contains(&b)) {
        return Ok(None);
    }
    let reader = windows::Storage::Streams::DataReader::CreateDataReader(&stream)?;
    reader.LoadAsync(size as u32)?.join()?;
    let mut bytes = vec![0u8; size as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(Some(format!("data:{kind};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))))
}

fn query() -> windows::core::Result<MediaState> {
    let mgr = Manager::RequestAsync()?.join()?;
    match pick(&mgr) {
        Some(s) => describe(&s, false),
        None => Ok(MediaState::default()),
    }
}

#[tauri::command]
pub async fn media_state() -> MediaState {
    if let Some(m) = watched() {
        return m;
    }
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
    // The session that is shown, not whichever Windows would send the key to.
    let done = tauri::async_runtime::spawn_blocking(move || {
        let shown = lock().shown.clone();
        let s = shown.or_else(|| pick(&Manager::RequestAsync().ok()?.join().ok()?))?;
        act(&s, &key, None).ok()
    })
    .await;
    if !matches!(done, Ok(Some(()))) {
        super::actions::chord(&[vk]);
    }
    // Give the player a moment to change state, then report it.
    tokio_sleep(250).await;
    Ok(media_state().await)
}

async fn tokio_sleep(ms: u64) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(std::time::Duration::from_millis(ms))).await;
}

// ------------------------------------------------------------------- watch

enum Msg {
    /// Something about the media changed.
    Look,
    Stop,
}

#[derive(Default)]
struct Watch {
    tx: Option<std::sync::mpsc::Sender<Msg>>,
    shown: Option<Session>,
    last: Option<MediaState>,
    /// The player someone picked.
    picked: Option<u32>,
}

fn state() -> &'static Mutex<Watch> {
    static S: OnceLock<Mutex<Watch>> = OnceLock::new();
    S.get_or_init(Default::default)
}

fn lock() -> std::sync::MutexGuard<'static, Watch> {
    state().lock().unwrap_or_else(|e| e.into_inner())
}

/// What the watcher last saw, while it runs.
fn watched() -> Option<MediaState> {
    lock().last.clone()
}

/// Start or stop following the media sessions (the notch turned on or off).
pub fn watch(on: bool) {
    let mut w = lock();
    match (on, w.tx.is_some()) {
        (true, false) => {
            let (tx, rx) = std::sync::mpsc::channel();
            w.tx = Some(tx.clone());
            drop(w);
            let started = std::thread::Builder::new().name("media".into()).spawn(move || {
                if let Err(e) = follow(tx, rx) {
                    uis_restore::log::line("app", &format!("media: {e}"));
                }
                let mut w = lock();
                w.shown = None;
                w.last = None;
                w.picked = None;
            });
            if let Err(e) = started {
                uis_restore::log::line("app", &format!("media: {e}"));
            }
        }
        (false, true) => {
            if let Some(tx) = w.tx.take() {
                let _ = tx.send(Msg::Stop);
            }
        }
        _ => {}
    }
}

fn follow(tx: std::sync::mpsc::Sender<Msg>, rx: std::sync::mpsc::Receiver<Msg>) -> windows::core::Result<()> {
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let mgr = Manager::RequestAsync()?.join()?;
    let poke = |tx: &std::sync::mpsc::Sender<Msg>| {
        let tx = tx.clone();
        move || {
            let _ = tx.send(Msg::Look);
        }
    };
    let (a, b) = (poke(&tx), poke(&tx));
    let sessions = mgr.SessionsChanged(&TypedEventHandler::new(move |_, _| {
        a();
        Ok(())
    }))?;
    let current = mgr.CurrentSessionChanged(&TypedEventHandler::new(move |_, _| {
        b();
        Ok(())
    }))?;
    // Every session is listened to: another one may start playing.
    let mut heard: Vec<(Session, [i64; 3], u32)> = Vec::new();
    let mut ids = 0u32;
    let mut was: Vec<Player> = Vec::new();
    let mut late_art = 0u8;
    let mut next = Ok(Msg::Look);
    loop {
        match next {
            Ok(Msg::Stop) | Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            Ok(Msg::Look) | Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
        }
        let all: Vec<Session> = mgr.GetSessions().map(|v| v.into_iter().collect()).unwrap_or_default();
        heard.retain(|(s, t, _)| {
            let keep = all.contains(s);
            if !keep {
                quiet(s, t);
            }
            keep
        });
        for s in all {
            if !heard.iter().any(|(h, ..)| *h == s) {
                let (a, b, c) = (poke(&tx), poke(&tx), poke(&tx));
                let t = [
                    s.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
                        a();
                        Ok(())
                    })),
                    s.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
                        b();
                        Ok(())
                    })),
                    s.TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
                        c();
                        Ok(())
                    })),
                ]
                .map(|r| r.unwrap_or(0));
                ids += 1;
                heard.push((s, t, ids));
            }
        }
        // A session without a title is a page that once made a sound: no player.
        let titled = |s: &Session| s.TryGetMediaPropertiesAsync().and_then(|p| p.join()).and_then(|p| p.Title()).is_ok_and(|t| !t.is_empty());
        let players: Vec<Player> = heard.iter().filter(|(s, ..)| titled(s)).map(|(s, _, id)| Player { id: *id, app: s.SourceAppUserModelId().ok().map(|a| a.to_string_lossy()).filter(|a| !a.is_empty()), playing: is_playing(s) }).collect();
        let current = mgr.GetCurrentSession().ok().and_then(|c| heard.iter().find(|(s, ..)| *s == c)).map(|h| h.2);
        let id = choose(&players, current, &mut lock().picked, &was);
        was = players.clone();
        let shown = heard.iter().find(|(.., i)| Some(*i) == id).map(|(s, ..)| s.clone());
        let mut now = shown.as_ref().and_then(|s| describe(s, true).ok()).filter(|m| m.title.is_some()).unwrap_or_default();
        (now.players, now.player) = (players, id.unwrap_or(0));
        // Browsers send the picture a little after the title: look again.
        let song = lock().last.as_ref().and_then(|l| l.title.clone());
        if song != now.title {
            late_art = 0;
        }
        let again = now.title.is_some() && now.art.is_none() && late_art < 3;
        let changed = {
            let mut w = lock();
            w.shown = shown;
            let changed = w.last.as_ref() != Some(&now);
            w.last = Some(now.clone());
            changed
        };
        if changed && let Some(app) = crate::hub::app() {
            let _ = tauri::Emitter::emit(app, "media-changed", &now);
        }
        next = if again {
            late_art += 1;
            rx.recv_timeout(std::time::Duration::from_millis(800))
        } else {
            rx.recv().map_err(|_| std::sync::mpsc::RecvTimeoutError::Disconnected)
        };
        // A burst of events is one look.
        if matches!(next, Ok(Msg::Look)) {
            std::thread::sleep(std::time::Duration::from_millis(40));
            while let Ok(m) = rx.try_recv() {
                if matches!(m, Msg::Stop) {
                    next = Ok(Msg::Stop);
                    break;
                }
            }
        }
    }
    for (s, t, _) in &heard {
        quiet(s, t);
    }
    let _ = mgr.RemoveSessionsChanged(sessions);
    let _ = mgr.RemoveCurrentSessionChanged(current);
    Ok(())
}

fn quiet(s: &Session, t: &[i64; 3]) {
    let _ = s.RemoveMediaPropertiesChanged(t[0]);
    let _ = s.RemovePlaybackInfoChanged(t[1]);
    let _ = s.RemoveTimelinePropertiesChanged(t[2]);
}

/// The notch's buttons, on the session it shows: "play-pause", "next",
/// "previous", "seek" to `ms`, "shuffle" (on or off) and "repeat" (all, one, off).
#[tauri::command]
pub async fn media_do(action: String, ms: Option<i64>) -> Result<(), String> {
    let Some(s) = lock().shown.clone() else { return Err("nothing is playing".into()) };
    act(&s, &action, ms)
}

/// Show this player from now on (two dots under the song, or a swipe).
#[tauri::command]
pub fn media_choose(id: u32) {
    let mut w = lock();
    w.picked = Some(id);
    if let Some(tx) = &w.tx {
        let _ = tx.send(Msg::Look);
    }
}

fn act(s: &Session, action: &str, ms: Option<i64>) -> Result<(), String> {
    match action {
        "play-pause" => s.TryTogglePlayPauseAsync().map(drop),
        "next" => s.TrySkipNextAsync().map(drop),
        "previous" => s.TrySkipPreviousAsync().map(drop),
        "seek" => {
            let start = s.GetTimelineProperties().and_then(|t| t.StartTime()).map(|t| t.duration).unwrap_or(0);
            s.TryChangePlaybackPositionAsync(start + ms.unwrap_or(0).max(0) * TICKS_PER_MS).map(drop)
        }
        "shuffle" => {
            let on = s.GetPlaybackInfo().and_then(|i| i.IsShuffleActive()).and_then(|v| v.Value()).unwrap_or(false);
            s.TryChangeShuffleActiveAsync(!on).map(drop)
        }
        "repeat" => {
            use MediaPlaybackAutoRepeatMode as R;
            let next = match s.GetPlaybackInfo().and_then(|i| i.AutoRepeatMode()).and_then(|v| v.Value()) {
                Ok(R::List) => R::Track,
                Ok(R::Track) => R::None,
                _ => R::List,
            };
            s.TryChangeAutoRepeatModeAsync(next).map(drop)
        }
        _ => return Err("unknown media action".into()),
    }
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(id: u32, playing: bool) -> Player {
        Player { id, app: None, playing }
    }

    #[test]
    fn the_player_that_plays_is_shown_and_a_pick_is_kept() {
        let mut picked = None;
        assert_eq!(choose(&[], None, &mut picked, &[]), None);
        assert_eq!(choose(&[p(1, false), p(2, true)], Some(1), &mut picked, &[]), Some(2));
        assert_eq!(choose(&[p(1, false), p(2, false)], Some(2), &mut picked, &[]), Some(2));
        let both = [p(1, true), p(2, true)];
        assert_eq!(choose(&both, Some(1), &mut picked, &both), Some(1));
        // Picked: stays, also when it is paused, while the other one goes on.
        picked = Some(2);
        assert_eq!(choose(&both, Some(1), &mut picked, &both), Some(2));
        assert_eq!(choose(&[p(1, true), p(2, false)], Some(1), &mut picked, &both), Some(2));
        // The other one stops and starts again while the picked one is silent.
        let silent = [p(1, false), p(2, false)];
        assert_eq!(choose(&silent, Some(1), &mut picked, &both), Some(2));
        assert_eq!(choose(&[p(1, true), p(2, false)], Some(1), &mut picked, &silent), Some(1));
        assert_eq!(picked, None);
    }

    #[test]
    fn a_picked_player_that_closes_gives_way() {
        let mut picked = Some(2);
        assert_eq!(choose(&[p(1, false)], Some(1), &mut picked, &[p(1, false), p(2, true)]), Some(1));
        assert_eq!(picked, None);
        // Picked by an id that never was: nothing breaks.
        picked = Some(99);
        assert_eq!(choose(&[p(1, true)], None, &mut picked, &[]), Some(1));
    }
}
