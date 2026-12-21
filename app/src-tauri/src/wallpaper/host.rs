//! The windows the live wallpaper is shown in, and what plays in them.
//!
//! On the desktop ours is a child of the desktop's own window, right below the
//! icons. It belongs to us: when this process ends, for whatever reason, Windows
//! removes it and the normal wallpaper is there again. Windows' wallpaper
//! setting is never written, the icons are never touched, and clicks go past.
//!
//! A child shares its input queue with its parent, so a window that does not
//! answer could hold up the desktop. This thread therefore does nothing but
//! answer messages: drawing runs on another one (`painter`), and videos are
//! played by Windows' own media engine, straight into a composition surface.

use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::{mpsc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

use windows::core::{w, Interface, Result, HSTRING};
use windows::Foundation::{TimeSpan, TypedEventHandler, Uri};
use windows::Media::Core::MediaSource;
use windows::Media::Playback::{MediaPlayer, MediaPlayerAudioCategory, MediaPlayerSurface};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::Graphics::Dxgi::IDXGISwapChain1;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::System::WinRT::Composition::{ICompositorDesktopInterop, ICompositorInterop};
use windows::Win32::System::WinRT::{CreateDispatcherQueueController, DispatcherQueueOptions, DQTAT_COM_STA, DQTYPE_THREAD_CURRENT};
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::UI::Composition::Desktop::DesktopWindowTarget;
use windows::UI::Composition::{CompositionStretch, Compositor, ICompositionSurface, SpriteVisual};
use windows::Foundation::Numerics::Vector2;

use super::scene::{Look, Painter};

#[derive(Clone, Debug, PartialEq)]
pub enum Source {
    Scene { look: Look, speed: f32 },
    Video { path: std::path::PathBuf, sound: bool },
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Place {
    /// Behind the desktop icons.
    Desktop,
    /// Right below this window of ours (the screen saver's clock).
    Under(isize),
    /// An ordinary window for tests.
    Plain,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Stage {
    pub place: Place,
    /// Screen pixels.
    pub area: [i32; 4],
    pub source: Source,
    pub fps: u32,
    /// Part of the screen's pixels that are drawn, 0..1.
    pub detail: f32,
}

enum Playing {
    Scene,
    Video { player: MediaPlayer, _surface: MediaPlayerSurface },
}

struct Shown {
    hwnd: HWND,
    stage: Stage,
    _target: DesktopWindowTarget,
    playing: Playing,
}

struct State {
    compositor: Compositor,
    shown: HashMap<String, Shown>,
}

thread_local! {
    static STATE: RefCell<Option<State>> = const { RefCell::new(None) };
}

type Job = Box<dyn FnOnce(&mut State) + Send>;
struct Q {
    tid: u32,
    jobs: Mutex<Vec<Job>>,
}
static QUEUE: OnceLock<Option<Q>> = OnceLock::new();
const WM_JOBS: u32 = WM_APP + 41;

fn queue() -> Option<&'static Q> {
    QUEUE
        .get_or_init(|| {
            let (tx, rx) = mpsc::channel();
            std::thread::Builder::new()
                .name("wallpaper".into())
                .spawn(move || unsafe {
                    let opts = DispatcherQueueOptions { dwSize: std::mem::size_of::<DispatcherQueueOptions>() as u32, threadType: DQTYPE_THREAD_CURRENT, apartmentType: DQTAT_COM_STA };
                    let _controller = CreateDispatcherQueueController(opts);
                    if let Ok(compositor) = Compositor::new() {
                        STATE.with(|s| *s.borrow_mut() = Some(State { compositor, shown: HashMap::new() }));
                    }
                    let mut msg = MSG::default();
                    // The queue exists from the first look at it.
                    let _ = PeekMessageW(&mut msg, None, 0, 0, PM_NOREMOVE);
                    let _ = tx.send(GetCurrentThreadId());
                    while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                        if msg.message == WM_JOBS && msg.hwnd.is_invalid() {
                            let jobs: Vec<Job> = QUEUE.get().and_then(|q| q.as_ref()).map(|q| std::mem::take(&mut *q.jobs.lock().unwrap())).unwrap_or_default();
                            for j in jobs {
                                STATE.with(|s| {
                                    if let Some(st) = s.borrow_mut().as_mut() {
                                        j(st);
                                    }
                                });
                            }
                            continue;
                        }
                        let _ = TranslateMessage(&msg);
                        DispatchMessageW(&msg);
                    }
                })
                .ok()?;
            Some(Q { tid: rx.recv().ok()?, jobs: Mutex::new(Vec::new()) })
        })
        .as_ref()
}

fn run(job: impl FnOnce(&mut State) + Send + 'static) {
    let Some(q) = queue() else { return };
    q.jobs.lock().unwrap().push(Box::new(job));
    unsafe {
        let _ = PostThreadMessageW(q.tid, WM_JOBS, WPARAM(0), LPARAM(0));
    }
}

// ------------------------------------------------------------------ drawing

struct Give<T>(T);
// Direct3D 11 devices and swap chains may be used from any thread, one at a
// time: the chain is made, drawn and shown on the painter's thread only.
unsafe impl<T> Send for Give<T> {}

struct Canvas {
    chain: Give<IDXGISwapChain1>,
    look: Look,
    speed: f32,
    every: Duration,
    /// Seconds of the scene's own time; stands still while paused.
    clock: f64,
    last: Instant,
    due: Instant,
    paused: bool,
}

enum Ask {
    Chain(u32, u32, mpsc::Sender<Option<Give<IDXGISwapChain1>>>),
}

#[derive(Default)]
struct Board {
    canvases: HashMap<String, Canvas>,
    asks: Vec<Ask>,
    /// Frames drawn since the start (tests, and the log).
    frames: u64,
}

static BOARD: Mutex<Option<Board>> = Mutex::new(None);
static WAKE: Condvar = Condvar::new();
static PAINTER: OnceLock<bool> = OnceLock::new();

fn with_board<R>(f: impl FnOnce(&mut Board) -> R) -> R {
    let r = f(BOARD.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(Board::default));
    WAKE.notify_all();
    r
}

pub fn frames() -> u64 {
    with_board(|b| b.frames)
}

/// The scene's time never jumps, and after four hours it runs back again, so
/// numbers stay small enough to move smoothly.
fn scene_time(clock: f64) -> f32 {
    const HALF: f64 = 4.0 * 3600.0;
    let t = clock % (2.0 * HALF);
    (if t < HALF { t } else { 2.0 * HALF - t }) as f32
}

fn painter() {
    let mut p = match Painter::new() {
        Ok(p) => p,
        Err(e) => return uis_restore::log::line("app", &format!("wallpaper: nothing to draw with: {}", e.message())),
    };
    let mut failures = 0;
    let mut guard = BOARD.lock().unwrap_or_else(|e| e.into_inner());
    loop {
        let board = guard.get_or_insert_with(Board::default);
        for Ask::Chain(w, h, back) in std::mem::take(&mut board.asks) {
            let _ = back.send(p.chain(w, h).ok().map(Give));
        }
        let now = Instant::now();
        let mut next: Option<Instant> = None;
        let mut lost = false;
        for c in board.canvases.values_mut().filter(|c| !c.paused) {
            if now >= c.due {
                // After a pause or a slow moment: carry on, never catch up.
                c.clock += now.duration_since(c.last).min(c.every * 3).as_secs_f64() * c.speed as f64;
                c.last = now;
                if p.present(&c.chain.0, &c.look, scene_time(c.clock)).is_err() {
                    lost = true;
                }
                board.frames += 1;
                c.due += c.every;
                if c.due < now {
                    c.due = now + c.every;
                }
            }
            next = Some(next.map_or(c.due, |n| n.min(c.due)));
        }
        if lost {
            // The graphics driver restarted: start again, a few times at most.
            failures += 1;
            board.canvases.clear();
            drop(guard);
            uis_restore::log::line("app", &format!("wallpaper: the graphics device was lost ({failures})"));
            std::thread::sleep(Duration::from_secs(2));
            match Painter::new() {
                Ok(n) if failures < 5 => p = n,
                _ => return,
            }
            super::refresh();
            guard = BOARD.lock().unwrap_or_else(|e| e.into_inner());
            continue;
        }
        guard = match next {
            // Nothing moves: sleep until something changes.
            None => WAKE.wait(guard).unwrap_or_else(|e| e.into_inner()),
            Some(n) => WAKE.wait_timeout(guard, n.saturating_duration_since(Instant::now())).unwrap_or_else(|e| e.into_inner()).0,
        };
    }
}

fn chain(width: u32, height: u32) -> Option<IDXGISwapChain1> {
    PAINTER.get_or_init(|| std::thread::Builder::new().name("wallpaper-paint".into()).spawn(painter).is_ok());
    let (tx, rx) = mpsc::channel();
    with_board(|b| b.asks.push(Ask::Chain(width, height, tx)));
    rx.recv_timeout(Duration::from_secs(3)).ok().flatten().map(|g| g.0)
}

// ------------------------------------------------------------------ windows

unsafe extern "system" fn wndproc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match m {
        WM_NCHITTEST => LRESULT(HTTRANSPARENT as isize),
        WM_MOUSEACTIVATE => LRESULT(MA_NOACTIVATE as isize),
        WM_ERASEBKGND => LRESULT(1),
        _ => unsafe { DefWindowProcW(h, m, w, l) },
    }
}

/// The desktop's window and its icon view. Since Windows 11 24H2 both are
/// layers of one window and ours fits between them; an older arrangement is
/// left alone.
pub fn desktop() -> std::result::Result<(HWND, HWND), &'static str> {
    unsafe {
        let p = FindWindowW(w!("Progman"), None).map_err(|_| "Windows' desktop is not running.")?;
        if GetWindowLongPtrW(p, GWL_EXSTYLE) as u32 & WS_EX_NOREDIRECTIONBITMAP.0 == 0 {
            return Err("This version of Windows builds its desktop in an older way. Update Windows to use a live wallpaper.");
        }
        let icons = FindWindowExW(Some(p), None, w!("SHELLDLL_DefView"), None).map_err(|_| "Windows' desktop is still starting.")?;
        Ok((p, icons))
    }
}

fn window(stage: &Stage) -> std::result::Result<HWND, String> {
    static CLASS: OnceLock<u16> = OnceLock::new();
    let [x, y, width, height] = stage.area;
    unsafe {
        let inst = GetModuleHandleW(None).map_err(|e| e.message())?;
        CLASS.get_or_init(|| RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(wndproc), hInstance: inst.into(), lpszClassName: w!("UISystemWallpaper"), ..Default::default() }));
        let mut ex = WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_NOREDIRECTIONBITMAP | WS_EX_LAYERED | WS_EX_TRANSPARENT;
        if matches!(stage.place, Place::Under(_)) {
            ex |= WS_EX_TOPMOST;
        }
        let h = CreateWindowExW(ex, w!("UISystemWallpaper"), &HSTRING::from(format!("{} wallpaper", crate::APP_NAME)), WS_POPUP, x, y, width, height, None, None, Some(inst.into()), None).map_err(|e| e.message())?;
        let _ = SetLayeredWindowAttributes(h, Default::default(), 255, LWA_ALPHA);
        let done = match stage.place {
            Place::Plain => SetWindowPos(h, Some(HWND_TOP), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW).map_err(|e| e.message()),
            Place::Under(top) => SetWindowPos(h, Some(HWND(top as *mut _)), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW).map_err(|e| e.message()),
            Place::Desktop => desktop().map_err(str::to_string).and_then(|(parent, icons)| {
                SetWindowLongPtrW(h, GWL_STYLE, (WS_CHILD | WS_CLIPSIBLINGS).0 as isize);
                SetParent(h, Some(parent)).map_err(|e| e.message())?;
                let mut r = RECT::default();
                let _ = GetWindowRect(parent, &mut r);
                SetWindowPos(h, Some(icons), x - r.left, y - r.top, width, height, SWP_NOACTIVATE | SWP_SHOWWINDOW).map_err(|e| e.message())
            }),
        };
        if let Err(e) = done {
            let _ = DestroyWindow(h);
            return Err(e);
        }
        Ok(h)
    }
}

/// file:/// address of a path, with everything unusual escaped.
fn file_uri(p: &std::path::Path) -> String {
    let mut s = String::from("file:///");
    for b in p.to_string_lossy().replace('\\', "/").bytes() {
        match b {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'/' | b':' | b'-' | b'_' | b'.' | b'~' => s.push(b as char),
            _ => s.push_str(&format!("%{b:02X}")),
        }
    }
    s
}

fn video(c: &Compositor, path: &std::path::Path, sound: bool, area: [i32; 4]) -> Result<(MediaPlayer, MediaPlayerSurface)> {
    let p = MediaPlayer::new()?;
    // Not "now playing": no media keys, no card in Windows or in our notch.
    p.CommandManager()?.SetIsEnabled(false)?;
    p.SetAudioCategory(MediaPlayerAudioCategory::Other)?;
    p.SetIsMuted(!sound)?;
    p.SetIsLoopingEnabled(true)?;
    let (w, h) = (area[2] as f32, area[3] as f32);
    p.MediaOpened(&TypedEventHandler::new(move |p: windows::core::Ref<MediaPlayer>, _| {
        // Decoded pictures are asked for at the screen's size, not the video's.
        if let Some(p) = p.as_ref() {
            let s = p.PlaybackSession()?;
            let (vw, vh) = (s.NaturalVideoWidth()?.max(1) as f32, s.NaturalVideoHeight()?.max(1) as f32);
            let k = (w / vw).max(h / vh).min(1.0);
            p.SetSurfaceSize(windows::Foundation::Size { Width: (vw * k).round(), Height: (vh * k).round() })?;
        }
        Ok(())
    }))?;
    p.MediaFailed(&TypedEventHandler::new(|_, e: windows::core::Ref<windows::Media::Playback::MediaPlayerFailedEventArgs>| {
        let what = e.as_ref().and_then(|e| e.Error().ok());
        uis_restore::log::line("app", &format!("wallpaper: the video cannot be played ({what:?})"));
        Ok(())
    }))?;
    p.SetSource(&MediaSource::CreateFromUri(&Uri::CreateUri(&HSTRING::from(file_uri(path)))?)?)?;
    let surface = p.GetSurface(c)?;
    Ok((p, surface))
}

fn fill(c: &Compositor, surface: &ICompositionSurface) -> Result<SpriteVisual> {
    let brush = c.CreateSurfaceBrushWithSurface(surface)?;
    brush.SetStretch(CompositionStretch::UniformToFill)?;
    let v = c.CreateSpriteVisual()?;
    v.SetRelativeSizeAdjustment(Vector2 { x: 1.0, y: 1.0 })?;
    v.SetBrush(&brush)?;
    // Comes up out of the normal wallpaper instead of popping in.
    let a = c.CreateScalarKeyFrameAnimation()?;
    a.InsertKeyFrame(0.0, 0.0)?;
    a.InsertKeyFrame(1.0, 1.0)?;
    a.SetDuration(TimeSpan { duration: 7_000_000 })?;
    a.SetDelayTime(TimeSpan { duration: 1_500_000 })?;
    v.SetOpacity(0.0)?;
    v.StartAnimation(&HSTRING::from("Opacity"), &a)?;
    Ok(v)
}

fn open(st: &State, key: &str, stage: Stage) -> std::result::Result<Shown, String> {
    let plain = |e: windows::core::Error| e.message();
    // Waiting for the painter happens before there is a window, so the desktop
    // never waits with us.
    let mut made = match &stage.source {
        Source::Scene { .. } => {
            let [_, _, w, h] = stage.area;
            let k = stage.detail.clamp(0.2, 1.0);
            Some(chain((w as f32 * k).round() as u32, (h as f32 * k).round() as u32).ok_or("The graphics chip did not answer.")?)
        }
        Source::Video { .. } => None,
    };
    let hwnd = window(&stage)?;
    let built = (|| {
        let c = &st.compositor;
        let interop: ICompositorDesktopInterop = c.cast().map_err(plain)?;
        let target = unsafe { interop.CreateDesktopWindowTarget(hwnd, false) }.map_err(plain)?;
        let playing = match &stage.source {
            Source::Scene { look, speed } => {
                let ch = made.take().unwrap();
                let make: ICompositorInterop = c.cast().map_err(plain)?;
                let surface = unsafe { make.CreateCompositionSurfaceForSwapChain(&ch) }.map_err(plain)?;
                target.SetRoot(&fill(c, &surface).map_err(plain)?).map_err(plain)?;
                let now = Instant::now();
                // Started somewhere in the middle: every start looks different.
                let clock = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| (d.as_secs() % 3000) as f64).unwrap_or(0.0);
                let canvas = Canvas { chain: Give(ch), look: *look, speed: *speed, every: Duration::from_secs_f64(1.0 / stage.fps.clamp(5, 120) as f64), clock, last: now, due: now, paused: false };
                with_board(|b| b.canvases.insert(key.to_string(), canvas));
                Playing::Scene
            }
            Source::Video { path, sound } => {
                let (player, surface) = video(c, path, *sound, stage.area).map_err(plain)?;
                let s: ICompositionSurface = surface.CompositionSurface().map_err(plain)?;
                target.SetRoot(&fill(c, &s).map_err(plain)?).map_err(plain)?;
                player.Play().map_err(plain)?;
                Playing::Video { player, _surface: surface }
            }
        };
        Ok((target, playing))
    })();
    match built {
        Ok((target, playing)) => Ok(Shown { hwnd, stage, _target: target, playing }),
        Err(e) => {
            unsafe {
                let _ = DestroyWindow(hwnd);
            }
            Err(e)
        }
    }
}

fn close(key: &str, s: Shown) {
    with_board(|b| b.canvases.remove(key));
    if let Playing::Video { player, .. } = &s.playing {
        let _ = player.Pause();
        let _ = player.Close();
    }
    unsafe {
        let _ = DestroyWindow(s.hwnd);
    }
}

/// Show exactly these: new ones open, changed ones change, others close.
/// `done` hears the first problem, in plain words.
pub fn show(want: Vec<(String, Stage)>, done: impl FnOnce(Option<String>) + Send + 'static) {
    if want.is_empty() && QUEUE.get().is_none() {
        return done(None);
    }
    run(move |st| {
        let mut problem = None;
        let gone: Vec<String> = st.shown.iter().filter(|(k, s)| !want.iter().any(|(w, _)| w == *k) || !unsafe { IsWindow(Some(s.hwnd)) }.as_bool()).map(|(k, _)| k.clone()).collect();
        for k in gone {
            if let Some(s) = st.shown.remove(&k) {
                close(&k, s);
            }
        }
        for (key, stage) in want {
            if let Some(s) = st.shown.get_mut(&key) {
                if s.stage == stage {
                    continue;
                }
                // Only the colours or the speed: the picture carries on.
                if let (Source::Scene { .. }, Source::Scene { look, speed }) = (&s.stage.source, &stage.source) {
                    if (s.stage.place, s.stage.area, s.stage.detail) == (stage.place, stage.area, stage.detail) {
                        with_board(|b| {
                            if let Some(c) = b.canvases.get_mut(&key) {
                                (c.look, c.speed) = (*look, *speed);
                                c.every = Duration::from_secs_f64(1.0 / stage.fps.clamp(5, 120) as f64);
                                c.due = Instant::now();
                            }
                        });
                        s.stage = stage;
                        continue;
                    }
                }
            }
            // The new one opens before the old one goes: never a bare moment.
            match open(st, &key, stage) {
                Ok(s) => {
                    if let Some(old) = st.shown.insert(key.clone(), s) {
                        let playing_scene = matches!(st.shown[&key].playing, Playing::Scene);
                        let kept = playing_scene.then(|| with_board(|b| b.canvases.remove(&key))).flatten();
                        close(&key, old);
                        if let Some(c) = kept {
                            with_board(|b| b.canvases.insert(key.clone(), c));
                        }
                    }
                }
                Err(e) => problem = problem.or(Some(e)),
            }
        }
        done(problem);
    });
}

/// Paused ones keep their last picture and cost nothing.
pub fn pause(which: Vec<(String, bool)>) {
    if QUEUE.get().is_none() {
        return;
    }
    run(move |st| {
        for (key, on) in which {
            let Some(s) = st.shown.get(&key) else { continue };
            match &s.playing {
                Playing::Scene => with_board(|b| {
                    if let Some(c) = b.canvases.get_mut(&key) {
                        if c.paused && !on {
                            (c.last, c.due) = (Instant::now(), Instant::now());
                        }
                        c.paused = on;
                    }
                }),
                Playing::Video { player, .. } => {
                    let _ = if on { player.Pause() } else { player.Play() };
                }
            }
        }
    });
}

/// Explorer put something between us and the icons, or in front of us.
pub fn settle() {
    if QUEUE.get().is_none() {
        return;
    }
    run(|st| {
        if let Ok((_, icons)) = desktop() {
            for s in st.shown.values().filter(|s| s.stage.place == Place::Desktop) {
                unsafe {
                    let _ = SetWindowPos(s.hwnd, Some(icons), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scene_time_never_jumps() {
        for c in [0.0, 100.0, 14399.99, 14400.0, 28799.99, 28800.0, 1e6] {
            assert!((scene_time(c) - scene_time(c + 0.02)).abs() < 0.05, "{c}");
            assert!((0.0..=14400.0).contains(&(scene_time(c) as f64)));
        }
    }

    #[test]
    fn paths_become_addresses() {
        assert_eq!(file_uri(std::path::Path::new(r"D:\Zoë B\50% #1.mp4")), "file:///D:/Zo%C3%AB%20B/50%25%20%231.mp4");
    }
}
