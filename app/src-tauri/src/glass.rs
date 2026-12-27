//! Native frosted glass for shell windows (dock): Windows.UI.Composition.
//!
//! A transparent WebView cannot blur what is behind its window, so the glass
//! is drawn natively, under the WebView: a `DesktopWindowTarget` on the shell
//! window (not topmost, so the WebView's icons draw over it) holds
//!
//!   root (slides for smart hide)
//!   └─ glass container, clipped to a soft box (shape.rs)
//!      ├─ blur: DWM's host backdrop (the desktop and windows behind, blurred),
//!      │        faded in by the Blur setting
//!      └─ tint: the glass colour
//!   └─ stroke: a hairline around the same rounded rectangle
//!
//! All composition objects live on one thread with a DispatcherQueue; commands
//! only queue closures for it, so they never block the UI or the main thread.
//! Composition works in physical pixels; the page talks in CSS pixels.

use std::cell::RefCell;
use std::collections::{BTreeMap, HashMap};
use std::sync::mpsc;
use std::sync::{Mutex, OnceLock};
use windows::core::{Interface, HSTRING};
use windows::Foundation::Numerics::{Vector2, Vector3};
use windows::Foundation::TimeSpan;
use windows::UI::Color;
use windows::UI::Composition::Desktop::DesktopWindowTarget;
use windows::UI::Composition::*;
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::Graphics::Dwm::DwmSetWindowAttribute;
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::System::WinRT::Composition::ICompositorDesktopInterop;
use windows::Win32::System::WinRT::{CreateDispatcherQueueController, DispatcherQueueOptions, DQTAT_COM_STA, DQTYPE_THREAD_CURRENT};
use crate::shape::{snap, Soft};
use windows::Win32::UI::WindowsAndMessaging::{DispatchMessageW, GetMessageW, PostThreadMessageW, TranslateMessage, MSG, WM_APP};

type Job = Box<dyn FnOnce(&mut State) + Send>;

struct Q {
    tid: u32,
    jobs: Mutex<Vec<Job>>,
}
static QUEUE: OnceLock<Q> = OnceLock::new();
const WM_JOBS: u32 = WM_APP + 77;

thread_local! {
    static STATE: RefCell<Option<State>> = const { RefCell::new(None) };
}

pub struct State {
    compositor: Compositor,
    wins: HashMap<isize, Win>,
}

/// One composition target per window; a window may hold several glass panels
/// (the top bar: the bar itself and the desktops strip), each sliding on its own.
struct Win {
    _target: DesktopWindowTarget,
    top: ContainerVisual,
    panels: HashMap<String, Glass>,
    /// A soft blur of what is behind, fading out to nothing at its edges (no box):
    /// the backdrop seen through two crossed gradient masks.
    haze: Option<Haze>,
    /// Blur alone, in outlines the page works out (the Aura dock): it draws the
    /// glass over them itself.
    outlines: Vec<Outline>,
}

struct Outline {
    visual: SpriteVisual,
    geometry: CompositionPathGeometry,
    tint: CompositionColorBrush,
}

struct Haze {
    /// Nested rounded layers of the blurred backdrop, each a little smaller and
    /// faint; together they build up towards the middle and fade out at the edges.
    /// (A gradient mask over the backdrop would be smoother, but Windows does not
    /// render the host backdrop through a mask brush.)
    layers: Vec<(SpriteVisual, CompositionRoundedRectangleGeometry, CompositionColorBrush)>,
}

const HAZE_LAYERS: usize = 8;

struct Glass {
    /// Stays put; may clip the panel to a fixed rectangle of the window.
    outer: ContainerVisual,
    /// Slides.
    root: ContainerVisual,
    glass: ContainerVisual,
    clip_geom: Soft,
    blur: SpriteVisual,
    tint_brush: CompositionColorBrush,
    stroke: ShapeVisual,
    stroke_geom: Soft,
    stroke_brush: CompositionColorBrush,
    /// Reflection: light across the top of the slab and a faint caustic along
    /// the bottom, where light bends through the thickness of the glass.
    sheen: [CompositionColorGradientStop; 4],
    /// Bright inner rim, the light caught by the slab's edges.
    rim_geom: Soft,
    rim: [CompositionColorGradientStop; 3],
    /// Soft shadow under the slab: faint rounded layers, each a little larger and
    /// lower (light from above). Off (transparent) unless the style asks for it.
    shadow: Vec<(SpriteVisual, CompositionRoundedRectangleGeometry, CompositionColorBrush)>,
    /// The look the page asked for (high contrast paints over it, and gives it
    /// back when high contrast goes off).
    look: Look,
}

const SHADOW_LAYERS: usize = 6;

const WHITE0: Color = Color { R: 255, G: 255, B: 255, A: 0 };

fn gradient(c: &Compositor, stops: &[f32]) -> windows::core::Result<(CompositionLinearGradientBrush, Vec<CompositionColorGradientStop>)> {
    let b = c.CreateLinearGradientBrush()?;
    b.SetStartPoint(Vector2 { x: 0.0, y: 0.0 })?;
    b.SetEndPoint(Vector2 { x: 0.0, y: 1.0 })?;
    let mut out = Vec::new();
    for &o in stops {
        let st = c.CreateColorGradientStopWithOffsetAndColor(o, WHITE0)?;
        b.ColorStops()?.Append(&st)?;
        out.push(st);
    }
    Ok((b, out))
}

fn start() -> &'static Q {
    QUEUE.get_or_init(|| {
        let (tx, rx) = mpsc::channel();
        std::thread::Builder::new()
            .name("glass".into())
            .spawn(move || unsafe {
                let opts = DispatcherQueueOptions {
                    dwSize: std::mem::size_of::<DispatcherQueueOptions>() as u32,
                    threadType: DQTYPE_THREAD_CURRENT,
                    apartmentType: DQTAT_COM_STA,
                };
                let _controller = CreateDispatcherQueueController(opts);
                match Compositor::new() {
                    Ok(compositor) => STATE.with(|s| *s.borrow_mut() = Some(State { compositor, wins: HashMap::new() })),
                    Err(e) => uis_restore::log::line("app", &format!("glass: no compositor: {e}")),
                }
                let _ = tx.send(GetCurrentThreadId());
                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    if msg.message == WM_JOBS {
                        let jobs: Vec<Job> = std::mem::take(&mut *QUEUE.get().unwrap().jobs.lock().unwrap());
                        STATE.with(|s| {
                            if let Some(st) = s.borrow_mut().as_mut() {
                                for j in jobs {
                                    j(st);
                                }
                            }
                        });
                        continue;
                    }
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            })
            .expect("glass thread");
        Q { tid: rx.recv().unwrap_or(0), jobs: Mutex::new(Vec::new()) }
    })
}

pub(crate) fn run(job: impl FnOnce(&mut State) + Send + 'static) {
    let q = start();
    let first = {
        let mut j = q.jobs.lock().unwrap();
        j.push(Box::new(job));
        j.len() == 1
    };
    if first {
        unsafe {
            let _ = PostThreadMessageW(q.tid, WM_JOBS, WPARAM(0), LPARAM(0));
        }
    }
}

pub(crate) fn rgba(c: [f32; 4]) -> Color {
    let b = |v: f32| (v.clamp(0.0, 255.0)) as u8;
    Color { R: b(c[0]), G: b(c[1]), B: b(c[2]), A: (c[3].clamp(0.0, 1.0) * 255.0).round() as u8 }
}

impl State {
    fn create(&mut self, hwnd: isize) -> windows::core::Result<&mut Glass> {
        self.panel(hwnd, "main")
    }

    /// This window's composition target (made once) and the container every
    /// piece of native glass in it goes into.
    pub(crate) fn host(&mut self, hwnd: isize) -> windows::core::Result<(Compositor, ContainerVisual)> {
        if !self.wins.contains_key(&hwnd) {
            let c = &self.compositor;
            unsafe {
                // Let DWM give this window the blurred backdrop of what is behind it.
                const DWMWA_USE_HOSTBACKDROPBRUSH: u32 = 17;
                let on: i32 = 1;
                let _ = DwmSetWindowAttribute(HWND(hwnd as *mut _), windows::Win32::Graphics::Dwm::DWMWINDOWATTRIBUTE(DWMWA_USE_HOSTBACKDROPBRUSH as i32), &on as *const _ as _, 4);
            }
            let interop: ICompositorDesktopInterop = c.cast()?;
            let target = unsafe { interop.CreateDesktopWindowTarget(HWND(hwnd as *mut _), false)? };
            let top = c.CreateContainerVisual()?;
            top.SetRelativeSizeAdjustment(Vector2 { x: 1.0, y: 1.0 })?;
            target.SetRoot(&top)?;
            self.wins.insert(hwnd, Win { _target: target, top, panels: HashMap::new(), haze: None, outlines: Vec::new() });
        }
        Ok((self.compositor.clone(), self.wins[&hwnd].top.clone()))
    }

    fn panel(&mut self, hwnd: isize, id: &str) -> windows::core::Result<&mut Glass> {
        self.host(hwnd)?;
        let win = self.wins.get_mut(&hwnd).unwrap();
        if !win.panels.contains_key(id) {
            let c = &self.compositor;
            let outer = c.CreateContainerVisual()?;
            outer.SetRelativeSizeAdjustment(Vector2 { x: 1.0, y: 1.0 })?;
            win.top.Children()?.InsertAtTop(&outer)?;
            let root = c.CreateContainerVisual()?;
            root.SetRelativeSizeAdjustment(Vector2 { x: 1.0, y: 1.0 })?;
            outer.Children()?.InsertAtTop(&root)?;

            let mut shadow = Vec::new();
            for _ in 0..SHADOW_LAYERS {
                let v = c.CreateSpriteVisual()?;
                let b = c.CreateColorBrushWithColor(Color { R: 0, G: 0, B: 0, A: 0 })?;
                v.SetBrush(&b)?;
                let geo = c.CreateRoundedRectangleGeometry()?;
                v.SetClip(&c.CreateGeometricClipWithGeometry(&geo)?)?;
                root.Children()?.InsertAtTop(&v)?;
                shadow.push((v, geo, b));
            }
            let glass = c.CreateContainerVisual()?;
            let clip_geom = Soft::new(c)?;
            glass.SetClip(&c.CreateGeometricClipWithGeometry(&clip_geom.geometry)?)?;
            let blur = c.CreateSpriteVisual()?;
            blur.SetRelativeSizeAdjustment(Vector2 { x: 1.0, y: 1.0 })?;
            blur.SetBrush(&c.CreateHostBackdropBrush()?)?;
            let tint = c.CreateSpriteVisual()?;
            tint.SetRelativeSizeAdjustment(Vector2 { x: 1.0, y: 1.0 })?;
            let tint_brush = c.CreateColorBrushWithColor(Color { R: 72, G: 72, B: 76, A: 102 })?;
            tint.SetBrush(&tint_brush)?;
            glass.Children()?.InsertAtTop(&blur)?;
            glass.Children()?.InsertAtTop(&tint)?;
            let (sheen_brush, sheen) = gradient(c, &[0.0, 0.22, 0.62, 1.0])?;
            let sheen_v = c.CreateSpriteVisual()?;
            sheen_v.SetRelativeSizeAdjustment(Vector2 { x: 1.0, y: 1.0 })?;
            sheen_v.SetBrush(&sheen_brush)?;
            glass.Children()?.InsertAtTop(&sheen_v)?;
            root.Children()?.InsertAtTop(&glass)?;

            let stroke = c.CreateShapeVisual()?;
            let stroke_geom = Soft::new(c)?;
            let shape = c.CreateSpriteShapeWithGeometry(&stroke_geom.geometry)?;
            let stroke_brush = c.CreateColorBrushWithColor(Color { R: 255, G: 255, B: 255, A: 36 })?;
            shape.SetStrokeBrush(&stroke_brush)?;
            shape.SetStrokeThickness(1.0)?;
            stroke.Shapes()?.Append(&shape)?;
            let rim_geom = Soft::new(c)?;
            let rim_shape = c.CreateSpriteShapeWithGeometry(&rim_geom.geometry)?;
            let (rim_brush, rim) = gradient(c, &[0.0, 0.5, 1.0])?;
            rim_shape.SetStrokeBrush(&rim_brush)?;
            rim_shape.SetStrokeThickness(1.25)?;
            stroke.Shapes()?.Append(&rim_shape)?;
            root.Children()?.InsertAtTop(&stroke)?;

            let four = |v: Vec<CompositionColorGradientStop>| -> [CompositionColorGradientStop; 4] { v.try_into().ok().unwrap() };
            let three = |v: Vec<CompositionColorGradientStop>| -> [CompositionColorGradientStop; 3] { v.try_into().ok().unwrap() };
            win.panels.insert(id.to_string(), Glass { outer, root, glass, clip_geom, blur, tint_brush, stroke, stroke_geom, stroke_brush, sheen: four(sheen), rim_geom, rim: three(rim), shadow, look: Look::CLEAR });
        }
        Ok(win.panels.get_mut(id).unwrap())
    }
}

impl Glass {
    fn place(&self, x: f32, y: f32, w: f32, h: f32, r: f32) -> windows::core::Result<()> {
        let (w, h) = (w.max(0.0), h.max(0.0));
        let r = r.min(w / 2.0).min(h / 2.0).max(0.0);
        self.glass.SetOffset(Vector3 { x, y, z: 0.0 })?;
        self.glass.SetSize(Vector2 { x: w, y: h })?;
        self.clip_geom.set(0.0, 0.0, w, h, r)?;
        // The hairline sits half a pixel inside the edge so it is not clipped.
        self.stroke.SetOffset(Vector3 { x, y, z: 0.0 })?;
        self.stroke.SetSize(Vector2 { x: w, y: h })?;
        self.stroke_geom.set(0.5, 0.5, w - 1.0, h - 1.0, r - 0.5)?;
        for (k, (v, g, _)) in self.shadow.iter().enumerate() {
            let i = 1.6 * (k + 1) as f32;
            let dy = 1.1 * (k + 1) as f32;
            let _ = v.SetOffset(Vector3 { x: x - i, y: y - i + dy, z: 0.0 });
            let _ = v.SetSize(Vector2 { x: w + 2.0 * i, y: h + 2.0 * i });
            let _ = g.SetSize(Vector2 { x: w + 2.0 * i, y: h + 2.0 * i });
            let _ = g.SetCornerRadius(Vector2 { x: r + i, y: r + i });
        }
        // The rim runs just inside the hairline.
        let i = 1.6;
        self.rim_geom.set(i, i, w - 2.0 * i, h - 2.0 * i, r - i)?;
        Ok(())
    }
}

pub(crate) fn scale_of(window: &tauri::WebviewWindow) -> f64 {
    // Shell windows: their monitor's scale. Others (Settings): the window's own.
    crate::shell::monitor_index(window.label())
        .and_then(crate::monitors::by_index)
        .map(|m| m.scale)
        .or_else(|| window.scale_factor().ok())
        .unwrap_or(1.0)
}

pub(crate) fn hwnd_of(window: &tauri::WebviewWindow) -> Result<isize, String> {
    crate::shell::hwnd(window).map(|h| h.0 as isize).ok_or_else(|| "no window".into())
}

/// The newest order of the page for each panel, by its number. These commands
/// run on several threads, and one could overtake the next: the glass then
/// stayed at the size before the last, with the icons outside of it.
static TURNS: Mutex<BTreeMap<(isize, String), f64>> = Mutex::new(BTreeMap::new());
/// Whether a later one was carried out already (then this one is not).
fn too_late(turns: &mut BTreeMap<(isize, String), f64>, hwnd: isize, panel: &str, turn: Option<f64>) -> bool {
    let Some(turn) = turn else { return false };
    let last = turns.entry((hwnd, panel.to_string())).or_insert(turn);
    // One that much older is not late: the page is a new one, and the clock of the
    // PC, where its numbers begin, was set back.
    let late = turn < *last && *last - turn < 1000.0;
    if !late {
        *last = turn;
    }
    late
}

/// How large the page of a dock thinks its window is, in real pixels, and
/// whether it hangs at the bottom or at the right.
#[derive(Clone, Copy)]
struct Page {
    size: [f64; 2],
    from: [bool; 2],
}
static PAGES: Mutex<BTreeMap<isize, Page>> = Mutex::new(BTreeMap::new());
/// The window and the page change their size a moment apart. Until both are the
/// same the glass keeps its distance from the edge of the screen it hangs at.
fn hang(page: Page, client: [f64; 2]) -> Vector3 {
    let off = |i: usize| if page.from[i] { (client[i] - page.size[i]).round() as f32 } else { 0.0 };
    Vector3 { x: off(0), y: off(1), z: 0.0 }
}
/// The page of a dock tells how large its window is, with every order about its
/// glass, also while it is magnified: with the size of before, the glass was
/// beside the icons for as long as the pointer stayed on the dock.
fn page_is(hwnd: isize, size: [f64; 2], pos: &str) {
    PAGES.lock().unwrap().insert(hwnd, Page { size, from: [pos == "right", pos == "bottom"] });
    resized(hwnd);
}
/// The window has another size now (shell.rs).
pub fn resized(hwnd: isize) {
    let Some(page) = PAGES.lock().unwrap().get(&hwnd).copied() else { return };
    let mut c = windows::Win32::Foundation::RECT::default();
    if unsafe { windows::Win32::UI::WindowsAndMessaging::GetClientRect(HWND(hwnd as *mut _), &mut c) }.is_err() {
        return;
    }
    let to = hang(page, [c.right as f64, c.bottom as f64]);
    run(move |st| {
        if let Some(g) = st.wins.get(&hwnd).and_then(|w| w.panels.get("main")) {
            let _ = g.outer.SetOffset(to);
        }
    });
}

/// Where the glass is: a rectangle and corner radius in CSS px of this window.
/// `page`: the dock's, its size and the edge it hangs at ("bottom", "right").
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn glass_place(window: tauri::WebviewWindow, rect: [f64; 4], radius: f64, panel: Option<String>, clip: Option<[f64; 4]>, turn: Option<f64>, page: Option<(f64, f64, String)>) -> Result<(), String> {
    let panel = panel.unwrap_or_else(|| "main".into());
    let h = hwnd_of(&window)?;
    // Held until the order is in the queue: nothing gets between.
    let mut tracks = TRACKS.lock().unwrap();
    if too_late(&mut TURNS.lock().unwrap(), h, &panel, turn) {
        return Ok(());
    }
    // The page places it itself: the magnification is over.
    if panel == "main" {
        tracks.retain(|t| t.hwnd != h);
    }
    let s = scale_of(&window);
    let [x, y, w, hh] = snap(rect[0] * s, rect[1] * s, rect[2] * s, rect[3] * s);
    let r = (radius * s) as f32;
    let clip = clip.map(|c| c.map(|v| (v * s) as f32));
    run(move |st| {
        let compositor = st.compositor.clone();
        if let Ok(g) = st.panel(h, &panel) {
            let _ = g.place(x, y, w, hh, r);
            // A fixed window of the window the panel shows through, as it slides.
            let _ = match clip {
                Some([cx, cy, cw, ch]) => (|| -> windows::core::Result<()> {
                    let geom = compositor.CreateRectangleGeometry()?;
                    geom.SetOffset(Vector2 { x: cx, y: cy })?;
                    geom.SetSize(Vector2 { x: cw.max(0.0), y: ch.max(0.0) })?;
                    g.outer.SetClip(&compositor.CreateGeometricClipWithGeometry(&geom)?)
                })(),
                None => g.outer.SetClip(None),
            };
        }
    });
    drop(tracks);
    if let Some((w, hh, edge)) = page {
        page_is(h, [w * s, hh * s], &edge);
    }
    Ok(())
}

/// How the glass looks: tint and hairline colours (`[r, g, b, alpha 0-1]`), and
/// how frosted it is. DWM supplies the backdrop already blurred (apps never get
/// sharp pixels of other windows), so the Blur setting fades that frosted
/// backdrop in over the clear view: 0 is clear glass, 24 (the default) fully frosted.
#[tauri::command]
///
/// `edge` (0-1) is how much light the slab's edges catch (a bright inner rim,
/// strongest at the top); `reflection` (0-1) the sheen across the top and the
/// faint caustic along the bottom. Both default to 0 (flat glass).
pub async fn glass_style(
    window: tauri::WebviewWindow,
    tint: [f32; 4],
    stroke: [f32; 4],
    blur: f32,
    panel: Option<String>,
    edge: Option<f32>,
    reflection: Option<f32>,
    shadow: Option<f32>,
) -> Result<(), String> {
    let panel = panel.unwrap_or_else(|| "main".into());
    let h = hwnd_of(&window)?;
    let e = edge.unwrap_or(0.0).clamp(0.0, 1.0);
    let rf = reflection.unwrap_or(0.0).clamp(0.0, 1.0);
    let sh = shadow.unwrap_or(0.0).clamp(0.0, 1.0);
    let look = Look { tint, stroke, blur, edge: e, reflection: rf, shadow: sh };
    let hc = high_contrast();
    run(move |st| {
        if let Ok(g) = st.panel(h, &panel) {
            g.paint(look, hc);
        }
    });
    Ok(())
}

/// A CSS cubic-bezier. The x of both points has to be within 0 and 1.
fn easing(c: &Compositor, [x1, y1, x2, y2]: [f32; 4]) -> windows::core::Result<CubicBezierEasingFunction> {
    c.CreateCubicBezierEasingFunction(Vector2 { x: x1.clamp(0.0, 1.0), y: y1 }, Vector2 { x: x2.clamp(0.0, 1.0), y: y2 })
}

/// All the glass of a window appears (`to` 1, coming from `dy` CSS px away) or
/// goes (`to` 0), together with its page. From where it is now; at once with
/// `ms` 0.
#[tauri::command]
pub async fn glass_fade(window: tauri::WebviewWindow, to: f32, ms: f64, dy: f64, curve: [f32; 4]) -> Result<(), String> {
    let h = hwnd_of(&window)?;
    let dy = (dy * scale_of(&window)) as f32;
    let to = to.clamp(0.0, 1.0);
    run(move |st| {
        let done = (|| -> windows::core::Result<()> {
            let (c, top) = st.host(h)?;
            let (opacity, offset) = (HSTRING::from("Opacity"), HSTRING::from("Offset"));
            let there = Vector3 { x: 0.0, y: if to > 0.0 { 0.0 } else { dy }, z: 0.0 };
            if ms <= 0.0 {
                top.StopAnimation(&opacity)?;
                top.StopAnimation(&offset)?;
                top.SetOpacity(to)?;
                return top.SetOffset(there);
            }
            let ease = easing(&c, curve)?;
            let length = TimeSpan { duration: (ms.min(2000.0) * 10_000.0) as i64 };
            let a = c.CreateScalarKeyFrameAnimation()?;
            a.InsertKeyFrameWithEasingFunction(1.0, to, &ease)?;
            a.SetDuration(length)?;
            top.StartAnimation(&opacity, &a)?;
            let b = c.CreateVector3KeyFrameAnimation()?;
            b.InsertKeyFrameWithEasingFunction(1.0, there, &ease)?;
            b.SetDuration(length)?;
            top.StartAnimation(&offset, &b)
        })();
        if let Err(e) = done {
            uis_restore::log::line("app", &format!("glass fade: {e}"));
        }
    });
    Ok(())
}

/// Slide the whole glass by (dx, dy) CSS px over `ms` (smart hide), with the
/// same curve as the page's CSS (lib/motion.ts).
#[tauri::command]
pub async fn glass_slide(window: tauri::WebviewWindow, dx: f64, dy: f64, ms: f64, curve: [f32; 4], panel: Option<String>, from: Option<[f64; 2]>) -> Result<(), String> {
    let panel = panel.unwrap_or_else(|| "main".into());
    let h = hwnd_of(&window)?;
    let s = scale_of(&window);
    let to = Vector3 { x: (dx * s) as f32, y: (dy * s) as f32, z: 0.0 };
    // Start from here (one call, so it cannot race a separate "jump" call).
    let from = from.map(|[fx, fy]| Vector3 { x: (fx * s) as f32, y: (fy * s) as f32, z: 0.0 });
    run(move |st| {
        let compositor = st.compositor.clone();
        if let Ok(g) = st.panel(h, &panel) {
            if ms <= 0.0 {
                let _ = g.root.StopAnimation(&HSTRING::from("Offset"));
                let _ = g.root.SetOffset(to);
                return;
            }
            let anim = || -> windows::core::Result<()> {
                let a = compositor.CreateVector3KeyFrameAnimation()?;
                if let Some(f) = from {
                    let _ = g.root.StopAnimation(&HSTRING::from("Offset"));
                    g.root.SetOffset(f)?;
                    a.InsertKeyFrame(0.0, f)?;
                }
                let ease = easing(&compositor, curve)?;
                a.InsertKeyFrameWithEasingFunction(1.0, to, &ease)?;
                a.SetDuration(TimeSpan { duration: (ms * 10_000.0) as i64 })?;
                g.root.StartAnimation(&HSTRING::from("Offset"), &a)?;
                Ok(())
            };
            if anim().is_err() {
                let _ = g.root.SetOffset(to);
            }
        }
    });
    Ok(())
}

/// The window is going away.
/// One glass item: a rectangle and corner radius, CSS px of the window.
#[derive(serde::Deserialize, Clone, Copy)]
pub struct Item {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub r: f64,
}

#[derive(serde::Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Look {
    pub tint: [f32; 4],
    pub stroke: [f32; 4],
    pub blur: f32,
    pub edge: f32,
    pub reflection: f32,
    /// Soft shadow under each piece, 0-1.
    #[serde(default)]
    pub shadow: f32,
}

impl Look {
    const CLEAR: Look = Look { tint: [0.0; 4], stroke: [0.0; 4], blur: 0.0, edge: 0.0, reflection: 0.0, shadow: 0.0 };
}

/// Windows high contrast: its window and text colours, if it is on.
pub fn high_contrast() -> Option<([f32; 4], [f32; 4])> {
    use windows::Win32::Graphics::Gdi::{GetSysColor, COLOR_WINDOW, COLOR_WINDOWTEXT};
    use windows::Win32::UI::Accessibility::{HCF_HIGHCONTRASTON, HIGHCONTRASTW};
    use windows::Win32::UI::WindowsAndMessaging::{SystemParametersInfoW, SPI_GETHIGHCONTRAST, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS};
    #[cfg(debug_assertions)]
    if DEV_HC.load(std::sync::atomic::Ordering::SeqCst) {
        return Some(([0.0, 0.0, 0.0, 1.0], [255.0, 255.0, 0.0, 1.0]));
    }
    let mut hc = HIGHCONTRASTW { cbSize: std::mem::size_of::<HIGHCONTRASTW>() as u32, ..Default::default() };
    let ok = unsafe { SystemParametersInfoW(SPI_GETHIGHCONTRAST, hc.cbSize, Some(&mut hc as *mut _ as *mut _), SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0)) }.is_ok();
    if !ok || (hc.dwFlags & HCF_HIGHCONTRASTON).0 == 0 {
        return None;
    }
    let c = |i| {
        let v = unsafe { GetSysColor(i) };
        [(v & 0xff) as f32, ((v >> 8) & 0xff) as f32, ((v >> 16) & 0xff) as f32, 1.0]
    };
    Some((c(COLOR_WINDOW), c(COLOR_WINDOWTEXT)))
}

/// Debug builds only: act as if high contrast were on (`--dev-high-contrast`).
#[cfg(debug_assertions)]
pub static DEV_HC: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// What is painted: the look asked for, or in high contrast a solid panel in
/// the system window colour with a text-colour outline, no blur, sheen or shadow.
pub fn contrast(look: Look, hc: Option<([f32; 4], [f32; 4])>) -> Look {
    match hc {
        None => look,
        Some((bg, fg)) => Look { tint: bg, stroke: fg, blur: 0.0, edge: 0.0, reflection: 0.0, shadow: 0.0 },
    }
}

impl Glass {
    /// Remember `look` and paint it (as high contrast allows).
    fn paint(&mut self, look: Look, hc: Option<([f32; 4], [f32; 4])>) {
        self.look = look;
        let l = contrast(look, hc);
        let white = |a: f32| rgba([255.0, 255.0, 255.0, a]);
        let _ = self.tint_brush.SetColor(rgba(l.tint));
        let _ = self.stroke_brush.SetColor(rgba(l.stroke));
        let _ = self.blur.SetOpacity((l.blur / 24.0).clamp(0.0, 1.0));
        let (e, rf) = (l.edge.clamp(0.0, 1.0), l.reflection.clamp(0.0, 1.0));
        for (s, a) in self.sheen.iter().zip([0.30 * rf, 0.07 * rf, 0.0, 0.10 * rf]) {
            let _ = s.SetColor(white(a));
        }
        for (s, a) in self.rim.iter().zip([0.70 * e, 0.10 * e, 0.32 * e]) {
            let _ = s.SetColor(white(a));
        }
        for (_, _, b) in &self.shadow {
            let _ = b.SetColor(rgba([0.0, 0.0, 0.0, 0.045 * l.shadow.clamp(0.0, 1.0)]));
        }
    }
}

/// High contrast went on or off: paint every panel again, and drop the haze
/// (a blur) while it is on.
pub fn refresh_contrast() {
    let hc = high_contrast();
    run(move |st| {
        let mut n = 0;
        for win in st.wins.values_mut() {
            for g in win.panels.values_mut() {
                let l = g.look;
                g.paint(l, hc);
                n += 1;
            }
            if hc.is_some()
                && let Some(hz) = &win.haze {
                    for (v, _, _) in &hz.layers {
                        let _ = v.SetOpacity(0.0);
                    }
                }
        }
        uis_restore::log::line("app", &format!("glass: high contrast {}, {n} panel(s) repainted", if hc.is_some() { "on" } else { "off" }));
    });
}

impl State {
    fn haze(&mut self, hwnd: isize) -> windows::core::Result<&Haze> {
        let c = self.compositor.clone();
        let win = self.wins.get_mut(&hwnd).ok_or_else(windows::core::Error::empty)?;
        if win.haze.is_none() {
            let mut layers = Vec::new();
            for _ in 0..HAZE_LAYERS {
                let v = c.CreateSpriteVisual()?;
                v.SetBrush(&c.CreateHostBackdropBrush()?)?;
                let g = c.CreateRoundedRectangleGeometry()?;
                v.SetClip(&c.CreateGeometricClipWithGeometry(&g)?)?;
                // The tint over this layer's backdrop (clipped and faded with it).
                let tint = c.CreateColorBrushWithColor(WHITE0)?;
                let tv = c.CreateSpriteVisual()?;
                tv.SetRelativeSizeAdjustment(Vector2 { x: 1.0, y: 1.0 })?;
                tv.SetBrush(&tint)?;
                v.Children()?.InsertAtTop(&tv)?;
                win.top.Children()?.InsertAtBottom(&v)?;
                layers.push((v, g, tint));
            }
            win.haze = Some(Haze { layers });
        }
        Ok(win.haze.as_ref().unwrap())
    }
}

/// Many glass items at once (the floating Controls): each its own panel, extra
/// panels from a previous layout hidden; and optionally the haze behind them, a
/// light blur of what is behind that fades out with no visible edge. `haze` is
/// `[x, y, w, h, opacity 0-1 in the middle, fade width, tint alpha]` (the tint is
/// the look's colour, under text).
#[tauri::command]
pub async fn glass_items(window: tauri::WebviewWindow, items: Vec<Item>, look: Look, haze: Option<[f64; 7]>, prefix: Option<String>) -> Result<(), String> {
    let h = hwnd_of(&window)?;
    let s = scale_of(&window) as f32;
    let prefix = prefix.unwrap_or_else(|| "item".into());
    let hc = high_contrast();
    // No haze (a blur behind the controls) in high contrast.
    let haze = if hc.is_some() { None } else { haze };
    run(move |st| {
        let n = items.len();
        for (i, it) in items.iter().enumerate() {
            if let Ok(g) = st.panel(h, &format!("{prefix}{i}")) {
                let k = f64::from(s);
                let [x, y, w, h] = snap(it.x * k, it.y * k, it.w * k, it.h * k);
                let _ = g.place(x, y, w, h, it.r as f32 * s);
                g.paint(look, hc);
                let _ = g.root.SetOpacity(1.0);
            }
        }
        if let Some(win) = st.wins.get(&h) {
            for (id, g) in &win.panels {
                let extra = id.strip_prefix(prefix.as_str()).and_then(|k| k.parse::<usize>().ok()).is_some_and(|k| k >= n);
                if extra {
                    let _ = g.root.SetOpacity(0.0);
                }
            }
        }
        match haze {
            Some([x, y, w, hh, op, fe, ta]) => {
                if let Ok(hz) = st.haze(h) {
                    let (x, y, w, hh, fe) = (x as f32 * s, y as f32 * s, w as f32 * s, hh as f32 * s, fe as f32 * s);
                    // Each layer's alpha so that all of them add up to `op` in the middle.
                    let a = 1.0 - (1.0 - (op as f32).clamp(0.0, 0.99)).powf(1.0 / HAZE_LAYERS as f32);
                    let step = fe / HAZE_LAYERS as f32;
                    let tint = rgba([look.tint[0], look.tint[1], look.tint[2], ta as f32]);
                    for (k, (v, g, tb)) in hz.layers.iter().enumerate() {
                        let _ = tb.SetColor(tint);
                        let i = step * k as f32;
                        let _ = v.SetOffset(Vector3 { x, y, z: 0.0 });
                        let _ = v.SetSize(Vector2 { x: w, y: hh });
                        let _ = g.SetOffset(Vector2 { x: i, y: i });
                        let _ = g.SetSize(Vector2 { x: (w - 2.0 * i).max(0.0), y: (hh - 2.0 * i).max(0.0) });
                        let r = (fe - i) + 20.0 * s;
                        let _ = g.SetCornerRadius(Vector2 { x: r, y: r });
                        let _ = v.SetOpacity(a);
                    }
                }
            }
            None => {
                if let Some(hz) = st.wins.get(&h).and_then(|w| w.haze.as_ref()) {
                    for (v, _, _) in &hz.layers {
                        let _ = v.SetOpacity(0.0);
                    }
                }
            }
        }
    });
    Ok(())
}

/// The blur of what is behind, inside these outlines (CSS px of the window, at
/// most four), and nowhere else. `opacity` 0-1; high contrast has no blur but a
/// solid ground.
#[tauri::command]
pub async fn glass_outlines(window: tauri::WebviewWindow, outlines: Vec<Vec<[f64; 2]>>, opacity: f32, tint: [f32; 4]) -> Result<(), String> {
    if outlines.len() > 4 || outlines.iter().any(|o| o.len() > 256 || o.iter().flatten().any(|v| !v.is_finite())) {
        return Err("outlines".into());
    }
    let h = hwnd_of(&window)?;
    let s = scale_of(&window);
    let tint = high_contrast().map_or(tint, |(bg, _)| bg);
    run(move |st| {
        let done = (|| -> windows::core::Result<()> {
            let (c, top) = st.host(h)?;
            let win = st.wins.get_mut(&h).ok_or_else(windows::core::Error::empty)?;
            while win.outlines.len() < outlines.len() {
                let visual = c.CreateSpriteVisual()?;
                visual.SetRelativeSizeAdjustment(Vector2 { x: 1.0, y: 1.0 })?;
                visual.SetBrush(&c.CreateHostBackdropBrush()?)?;
                let geometry = c.CreatePathGeometry()?;
                visual.SetClip(&c.CreateGeometricClipWithGeometry(&geometry)?)?;
                let brush = c.CreateColorBrushWithColor(WHITE0)?;
                let over = c.CreateSpriteVisual()?;
                over.SetRelativeSizeAdjustment(Vector2 { x: 1.0, y: 1.0 })?;
                over.SetBrush(&brush)?;
                visual.Children()?.InsertAtTop(&over)?;
                top.Children()?.InsertAtBottom(&visual)?;
                win.outlines.push(Outline { visual, geometry, tint: brush });
            }
            for (i, o) in win.outlines.iter().enumerate() {
                match outlines.get(i) {
                    Some(points) if points.len() > 2 => {
                        let points: Vec<(f64, f64)> = points.iter().map(|[x, y]| (x * s, y * s)).collect();
                        o.geometry.SetPath(&crate::shape::path(&points)?)?;
                        o.tint.SetColor(rgba(tint))?;
                        o.visual.SetOpacity(opacity.clamp(0.0, 1.0))?;
                    }
                    _ => o.visual.SetOpacity(0.0)?,
                }
            }
            Ok(())
        })();
        if let Err(e) = done {
            uis_restore::log::line("app", &format!("glass outlines: {e}"));
        }
    });
    Ok(())
}

pub fn forget(window: &tauri::WebviewWindow) {
    if let Ok(h) = hwnd_of(window) {
        PAGES.lock().unwrap().remove(&h);
        TURNS.lock().unwrap().retain(|(w, _), _| *w != h);
        run(move |st| {
            st.wins.remove(&h);
        });
    }
}

// ------------------------------------------------------------ magnification
// While the pointer is on the dock, the glass ends follow the magnification.
// Instead of the page sending the glass every frame, the page sends the dock's
// layout once when the pointer enters (and once when it leaves); this loop,
// paced by DWM's frame clock, reads the cursor and works out the glass ends
// with the same formula the page uses for the icons (Dock.tsx `map`).

#[derive(serde::Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    rest_start: f64,
    rest_len: f64,
    pitch: f64,
    /// Peak scale (1 = magnification off or reduced motion).
    m: f64,
    /// Half-width of the bump, in pitches.
    reach: f64,
    main_len: f64,
    margin: f64,
    dock_h: f64,
    radius: f64,
    /// "bottom" | "left" | "right"
    pos: String,
    /// The window, CSS px.
    w: f64,
    h: f64,
    /// 1 while hovered, 0 to settle back.
    target: f64,
    /// Spring rate, 1/s (Dock.tsx `SPRING_W` x animation speed).
    omega: f64,
    /// Where the pointer was when it left (the page keeps that spot while settling).
    pointer: Option<f64>,
}

struct Tracking {
    t: Track,
    hwnd: isize,
    scale: f64,
    from: f64,
    /// Velocity when the spring was last (re)started, per second.
    vel: f64,
    amount: f64,
    since: std::time::Instant,
    pointer: f64,
}

static TRACKS: Mutex<Vec<Tracking>> = Mutex::new(Vec::new());
static TRACKER_RUNNING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// The page's spring (Dock.tsx `spring`): position and velocity `t` s after a
/// (re)start from `from` with velocity `v0`, critically damped at rate `w`.
fn spring(from: f64, v0: f64, target: f64, t: f64, w: f64) -> (f64, f64) {
    let c1 = from - target;
    let c2 = v0 + w * c1;
    let e = (-w * t).exp();
    (target + (c1 + c2 * t) * e, (c2 - w * (c1 + c2 * t)) * e)
}
fn spring_done(x: f64, v: f64, target: f64) -> bool {
    (x - target).abs() < 1e-3 && v.abs() < 0.05
}

/// Glass ends for the pointer at `p` with magnification `a` = (M - 1) · amount.
fn glass_ends(t: &Track, p: f64, a: f64) -> (f64, f64) {
    let map = |u: f64| {
        if a <= 0.0 {
            return u;
        }
        let d = (u - p) / t.pitch;
        let k = d.abs().min(t.reach);
        u + d.signum() * a * t.pitch * (k / 2.0 + (t.reach / (2.0 * std::f64::consts::PI)) * (std::f64::consts::PI * k / t.reach).sin())
    };
    let (mut s, mut e) = (map(t.rest_start), map(t.rest_start + t.rest_len));
    let shift = (4.0 - s).max(0.0) - (e - (t.main_len - 4.0)).max(0.0);
    s += shift;
    e += shift;
    (s, e)
}

fn cursor_main(tr: &Tracking) -> Option<f64> {
    use windows::Win32::Foundation::{POINT, RECT};
    use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetWindowRect};
    let mut p = POINT::default();
    let mut r = RECT::default();
    unsafe {
        GetCursorPos(&mut p).ok()?;
        GetWindowRect(HWND(tr.hwnd as *mut _), &mut r).ok()?;
    }
    let (x, y) = ((p.x - r.left) as f64 / tr.scale, (p.y - r.top) as f64 / tr.scale);
    Some(if tr.t.pos == "bottom" { x } else { y })
}

fn tracker_loop() {
    loop {
        unsafe {
            let _ = windows::Win32::Graphics::Dwm::DwmFlush();
        }
        {
            let mut all = TRACKS.lock().unwrap();
            for tr in all.iter_mut() {
                let (x, v) = spring(tr.from, tr.vel, tr.t.target, tr.since.elapsed().as_secs_f64(), tr.t.omega.max(1.0));
                let done = spring_done(x, v, tr.t.target);
                tr.amount = if done { tr.t.target } else { x.clamp(0.0, 1.0) };
                if tr.t.target > 0.0
                    && let Some(p) = cursor_main(tr) {
                        tr.pointer = p;
                    }
                let a = (tr.t.m - 1.0) * tr.amount;
                let (s, e) = glass_ends(&tr.t, tr.pointer, a);
                let t = &tr.t;
                let (x, y, w, h) = match t.pos.as_str() {
                    "bottom" => (s, t.h - t.margin - t.dock_h, e - s, t.dock_h),
                    "left" => (t.margin, s, t.dock_h, e - s),
                    _ => (t.w - t.margin - t.dock_h, s, t.dock_h, e - s),
                };
                let sc = tr.scale;
                let settled = done && t.target == 0.0;
                // At rest, whole physical pixels (crisp edges).
                let f = |v: f64| if settled { (v * sc).round() as f32 } else { (v * sc) as f32 };
                let (hw, r) = (tr.hwnd, (t.radius * sc) as f32);
                let rect = (f(x), f(y), f(x + w) - f(x), f(y + h) - f(y));
                // While the list is held: what the page asks for next comes after it.
                run(move |st: &mut State| {
                    if let Ok(g) = st.create(hw) {
                        let _ = g.place(rect.0, rect.1, rect.2, rect.3, r);
                    }
                });
            }
            all.retain(|tr| !(tr.t.target == 0.0 && tr.amount <= 0.0));
            if all.is_empty() {
                TRACKER_RUNNING.store(false, std::sync::atomic::Ordering::SeqCst);
            }
        }
        if !TRACKER_RUNNING.load(std::sync::atomic::Ordering::SeqCst) {
            return;
        }
    }
}

/// Start (target 1) or settle (target 0) the glass's magnification tracking;
/// `None` stops it at once (the page places the glass itself, e.g. dragging).
#[tauri::command]
pub async fn glass_track(window: tauri::WebviewWindow, track: Option<Track>, turn: Option<f64>) -> Result<(), String> {
    let hwnd = hwnd_of(&window)?;
    let scale = scale_of(&window);
    let mut all = TRACKS.lock().unwrap();
    if too_late(&mut TURNS.lock().unwrap(), hwnd, "main", turn) {
        return Ok(());
    }
    let Some(t) = track else {
        all.retain(|tr| tr.hwnd != hwnd);
        return Ok(());
    };
    page_is(hwnd, [t.w * scale, t.h * scale], &t.pos);
    let now = std::time::Instant::now();
    if let Some(tr) = all.iter_mut().find(|tr| tr.hwnd == hwnd) {
        if tr.t.target != t.target {
            // Restart from where the spring is, with its velocity.
            let (x, v) = spring(tr.from, tr.vel, tr.t.target, tr.since.elapsed().as_secs_f64(), tr.t.omega.max(1.0));
            tr.from = x.clamp(0.0, 1.0);
            tr.vel = if spring_done(x, v, tr.t.target) { 0.0 } else { v };
            tr.since = now;
        }
        if let Some(p) = t.pointer {
            tr.pointer = p;
        }
        tr.scale = scale;
        tr.t = t;
    } else {
        if t.target == 0.0 {
            return Ok(()); // nothing magnified: nothing to settle
        }
        let pointer = t.pointer.unwrap_or(t.rest_start);
        all.push(Tracking { t, hwnd, scale, from: 0.0, vel: 0.0, amount: 0.0, since: now, pointer });
    }
    if !TRACKER_RUNNING.swap(true, std::sync::atomic::Ordering::SeqCst) {
        std::thread::Builder::new().name("glass-track".into()).spawn(tracker_loop).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod spring_tests {
    use super::*;
    #[test]
    fn spring_settles_without_overshoot() {
        let w = 42.0;
        let mut last = 0.0;
        for i in 0..=30 {
            let (x, _) = spring(0.0, 0.0, 1.0, i as f64 / 60.0, w);
            assert!(x >= last - 1e-12 && x <= 1.0, "monotone, no overshoot");
            last = x;
        }
        // The video: about 58 % of the way at 50 ms, 75 % at 67 ms.
        assert!((spring(0.0, 0.0, 1.0, 0.050, w).0 - 0.62).abs() < 0.06);
        assert!((spring(0.0, 0.0, 1.0, 0.067, w).0 - 0.77).abs() < 0.06);
        let (x, v) = spring(0.0, 0.0, 1.0, 0.3, w);
        assert!(spring_done(x, v, 1.0));
    }
    #[test]
    fn retarget_keeps_velocity_continuous() {
        let w = 42.0;
        let (x, v) = spring(0.0, 0.0, 1.0, 0.04, w);
        let (x2, v2) = spring(x, v, 0.0, 0.0, w);
        assert!((x2 - x).abs() < 1e-12 && (v2 - v).abs() < 1e-9);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_older_order_never_undoes_a_newer_one() {
        let mut t = BTreeMap::new();
        assert!(!too_late(&mut t, 1, "main", Some(5.0)));
        assert!(!too_late(&mut t, 1, "main", Some(7.0)));
        assert!(too_late(&mut t, 1, "main", Some(6.0)), "overtaken on the way");
        assert!(!too_late(&mut t, 1, "main", Some(8.0)));
        assert!(!too_late(&mut t, 1, "bar", Some(2.0)), "each panel has its own");
        assert!(!too_late(&mut t, 2, "main", Some(2.0)), "and each window");
        assert!(!too_late(&mut t, 1, "main", None), "a page that does not count");
        assert!(!too_late(&mut t, 1, "main", Some(-9000.0)), "the clock was set back");
        assert!(!too_late(&mut t, 1, "main", Some(-8999.0)));
    }

    #[test]
    fn glass_hangs_at_its_edge_while_the_window_grows() {
        let bottom = Page { size: [1920.0, 200.0], from: [false, true] };
        assert_eq!(hang(bottom, [1920.0, 150.0]).y, -50.0, "the page knew first");
        assert_eq!(hang(bottom, [1920.0, 260.0]).y, 60.0, "the window was first");
        assert_eq!((hang(bottom, [1920.0, 200.0]).x, hang(bottom, [1920.0, 200.0]).y), (0.0, 0.0));
        let left = Page { size: [200.0, 1080.0], from: [false, false] };
        assert_eq!(hang(left, [260.0, 1080.0]).x, 0.0);
        let right = Page { size: [200.0, 1080.0], from: [true, false] };
        assert_eq!(hang(right, [260.0, 1080.0]).x, 60.0);
    }

    #[test]
    fn high_contrast_paints_solid_system_colours() {
        let look = Look { tint: [30.0, 30.0, 40.0, 0.4], stroke: [255.0, 255.0, 255.0, 0.2], blur: 24.0, edge: 0.6, reflection: 0.5, shadow: 1.0 };
        assert_eq!(contrast(look, None), look, "no high contrast: as asked");
        let bg = [0.0, 0.0, 0.0, 1.0];
        let fg = [255.0, 255.0, 0.0, 1.0];
        let l = contrast(look, Some((bg, fg)));
        assert_eq!((l.tint, l.stroke), (bg, fg));
        assert_eq!((l.blur, l.edge, l.reflection, l.shadow), (0.0, 0.0, 0.0, 0.0), "no blur, sheen, rim or shadow");
        assert_eq!(l.tint[3], 1.0, "opaque");
    }
}
