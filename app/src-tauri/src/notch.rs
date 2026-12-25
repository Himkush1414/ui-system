//! The notch's native side: its glass, its shadow and its clickable area.
//!
//! One outline (`outline`) describes the whole shape: hollow curves into the
//! screen edge when attached, all corners round when floating. The glass, the
//! edge light and the shadow are cut from the same animated path, so they can
//! never drift apart. A movement is a spring worked out here, turned into key
//! frames and played by Windows' compositor: no code runs per frame. The page
//! (views/Notch.tsx) uses the same numbers from lib/notch.ts for its contents.
//!
//! The window region is the shape itself (clicks outside always go through);
//! the soft shadow, which is outside the shape, lives in a second window that
//! ignores the mouse.
//!
//! `GeometrySource` (handing a Direct2D geometry to the compositor) is adapted
//! from PixelPerch, src/render/shoulder.rs, Copyright (c) 2026 Rover1218, MIT
//! licence (THIRD_PARTY_NOTICES.txt).

use std::cell::RefCell;
use std::collections::HashMap;
use std::time::Instant;

use windows::core::{w, Interface, HSTRING};
use windows::Foundation::Numerics::Vector2;
use windows::Foundation::TimeSpan;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{CombineRgn, CreatePolygonRgn, CreateRectRgn, DeleteObject, OffsetRgn, SetWindowRgn, RGN_OR, WINDING};
use windows::Win32::System::WinRT::Composition::ICompositorDesktopInterop;
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::UI::Composition::Desktop::DesktopWindowTarget;
use windows::UI::Composition::{
    CompositionColorBrush, CompositionColorGradientStop, CompositionPath, CompositionPathGeometry, CompositionStrokeLineJoin, Compositor, ContainerVisual, SpriteVisual,
};

use crate::glass;
use crate::shape::{corner_at, corner_of};

// ------------------------------------------------------------------- shape

/// A notch shape: centre line, top edge, body size, corner radius, and the
/// width of the hollow curves into the screen edge (0: floating).
#[derive(serde::Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Shape {
    pub cx: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub r: f64,
    pub s: f64,
}

impl Shape {
    fn values(self) -> [f64; 6] {
        [self.cx, self.y, self.w, self.h, self.r, self.s]
    }
    fn of([cx, y, w, h, r, s]: [f64; 6]) -> Shape {
        Shape { cx, y, w: w.max(0.0), h: h.max(0.0), r: r.max(0.0), s: s.max(0.0) }
    }
    fn scaled(self, k: f64) -> Shape {
        Shape::of(self.values().map(|v| v * k))
    }
}

/// Steps per corner.
const STEPS: usize = 14;
/// An attached notch goes on this far above the screen's edge, so no line of
/// the desktop can show between the two.
const OVER: f64 = 2.0;

/// The outline (over the screen's edge when it hangs), from the top left end down, along the bottom and up again.
/// Always the same number of points, so one shape can turn into another.
/// The body's corners are continuous curves (superellipses reaching 1.2 radii
/// along each side, passing where a circle of the radius would).
pub fn outline(sh: Shape) -> Vec<(f64, f64)> {
    let (x0, x1) = (sh.cx - sh.w / 2.0, sh.cx + sh.w / 2.0);
    let (top, bottom) = (sh.y, sh.y + sh.h);
    let hangs = sh.s > 0.01;
    let s = if hangs { sh.s.min(sh.h) } else { 0.0 };
    let room = (sh.w / 2.0).min(if hangs { sh.h - s } else { sh.h / 2.0 }).max(0.0);
    let (reach, n) = corner_of(sh.r, room);
    let corner = |i: usize| corner_at(n, i, STEPS);
    let mut left = Vec::with_capacity(4 * (STEPS + 1) + 2);
    left.push(if hangs { (x0 - s, top - OVER) } else { (x0 + reach, top) });
    for i in 0..=STEPS {
        if hangs {
            let a = std::f64::consts::FRAC_PI_2 * i as f64 / STEPS as f64;
            left.push((x0 - s + s * a.sin(), top + s - s * a.cos()));
        } else {
            let (along, down) = corner(i);
            left.push((x0 + reach * along, top + reach * down));
        }
    }
    for i in 0..=STEPS {
        let (up, along) = corner(i);
        left.push((x0 + reach * along, bottom - reach * up));
    }
    let mirrored: Vec<(f64, f64)> = left.iter().rev().map(|&(x, y)| (x0 + x1 - x, y)).collect();
    left.extend(mirrored);
    left
}

/// A spring at rate `w` (rad/s) with damping `z` (1 = no overshoot): position
/// and speed `t` seconds after leaving `from` at speed `v0`.
pub fn spring(from: f64, v0: f64, to: f64, t: f64, w: f64, z: f64) -> (f64, f64) {
    let x0 = from - to;
    if z >= 0.999 {
        let b = v0 + w * x0;
        let e = (-w * t).exp();
        return (to + (x0 + b * t) * e, (b - w * (x0 + b * t)) * e);
    }
    let wd = w * (1.0 - z * z).sqrt();
    let b = (v0 + z * w * x0) / wd;
    let (sin, cos) = (wd * t).sin_cos();
    let e = (-z * w * t).exp();
    (to + e * (x0 * cos + b * sin), e * ((b * wd - z * w * x0) * cos - (x0 * wd + z * w * b) * sin))
}

/// A movement in progress, in physical px.
#[derive(Clone, Copy, Debug)]
struct Move {
    from: [f64; 6],
    speed: [f64; 6],
    to: [f64; 6],
    since: Instant,
    w: f64,
    z: f64,
}

impl Move {
    fn at(&self, t: f64) -> ([f64; 6], [f64; 6]) {
        let mut x = [0.0; 6];
        let mut v = [0.0; 6];
        for i in 0..6 {
            (x[i], v[i]) = spring(self.from[i], self.speed[i], self.to[i], t, self.w, self.z);
        }
        (x, v)
    }
    /// Seconds until it is within a quarter pixel for good.
    fn length(&self) -> f64 {
        let far = (0..6).map(|i| (self.from[i] - self.to[i]).abs() + self.speed[i].abs() / self.w).fold(0.0, f64::max);
        let slow = if self.z >= 0.999 { 0.7 } else { self.z };
        ((far / 0.25).max(1.0).ln() / (slow * self.w)).clamp(0.05, 1.5)
    }
}

// --------------------------------------------------------------- geometry

fn path(shape: Shape) -> windows::core::Result<CompositionPath> {
    crate::shape::path(&outline(shape))
}

// ------------------------------------------------------------------ glass

/// The shadow is this many strokes of the outline, one inside the other, each a
/// CSS pixel wider on both sides: at 100 % no step is wider than a pixel, so it
/// is a soft fall and no rings (seven of two pixels were; seen 25 Dec 2026).
const SHADOW: usize = 14;
/// What stroke `i` adds, so that together they fall off as the square of the
/// distance: dark only right at the glass.
fn shade(i: usize) -> f32 {
    0.27 * (2 * (SHADOW - i) - 1) as f32 / (SHADOW * SHADOW) as f32
}

struct Notch {
    geometry: CompositionPathGeometry,
    blur: SpriteVisual,
    tint: CompositionColorBrush,
    /// Edge light: nothing at the screen edge, brightest along the bottom.
    edge: [CompositionColorGradientStop; 3],
    /// Each from its upper end to its lower: at the screen's edge there is hardly any.
    shadow: Vec<[CompositionColorGradientStop; 2]>,
    shade: std::cell::Cell<(f32, bool)>,
    shadow_root: ContainerVisual,
    shadow_window: isize,
    _shadow_target: DesktopWindowTarget,
    moving: Option<Move>,
}

thread_local! {
    /// By window handle; only the glass thread uses it.
    static NOTCHES: RefCell<HashMap<isize, Notch>> = RefCell::new(HashMap::new());
}

/// The shadow's window never takes a click, the focus or a place in Alt+Tab.
fn shadow_window() -> windows::core::Result<HWND> {
    unsafe extern "system" fn proc(h: HWND, m: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
        unsafe { DefWindowProcW(h, m, wp, lp) }
    }
    unsafe {
        let class = WNDCLASSW { lpfnWndProc: Some(proc), lpszClassName: w!("DreamUiShadow"), ..Default::default() };
        RegisterClassW(&class); // Again: refused, and the first one is used.
        let ex = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST | WS_EX_NOREDIRECTIONBITMAP;
        let h = CreateWindowExW(ex, w!("DreamUiShadow"), w!(""), WS_POPUP, 0, 0, 1, 1, None, None, None, None)?;
        let _ = SetLayeredWindowAttributes(h, windows::Win32::Foundation::COLORREF(0), 255, LWA_ALPHA);
        Ok(h)
    }
}

impl Notch {
    fn new(c: &Compositor, top: &ContainerVisual) -> windows::core::Result<Notch> {
        let one = Vector2 { x: 1.0, y: 1.0 };
        let clear = glass::rgba([0.0; 4]);
        let geometry = c.CreatePathGeometry()?;
        let body = c.CreateContainerVisual()?;
        body.SetRelativeSizeAdjustment(one)?;
        body.SetClip(&c.CreateGeometricClipWithGeometry(&geometry)?)?;
        let blur = c.CreateSpriteVisual()?;
        blur.SetRelativeSizeAdjustment(one)?;
        blur.SetBrush(&c.CreateHostBackdropBrush()?)?;
        let tint = c.CreateColorBrushWithColor(clear)?;
        let tinted = c.CreateSpriteVisual()?;
        tinted.SetRelativeSizeAdjustment(one)?;
        tinted.SetBrush(&tint)?;
        body.Children()?.InsertAtTop(&blur)?;
        body.Children()?.InsertAtTop(&tinted)?;
        top.Children()?.InsertAtTop(&body)?;

        let light = c.CreateLinearGradientBrush()?;
        light.SetStartPoint(Vector2 { x: 0.0, y: 0.0 })?;
        light.SetEndPoint(Vector2 { x: 0.0, y: 1.0 })?;
        let mut stops = Vec::new();
        for at in [0.0, 0.3, 1.0] {
            let s = c.CreateColorGradientStopWithOffsetAndColor(at, clear)?;
            light.ColorStops()?.Append(&s)?;
            stops.push(s);
        }
        // Inside the same mask as the glass: of a line two pixels wide on the
        // outline the inner one is left. On the outline itself it lay half on one
        // row of pixels and half on the next, a grey smear around the notch.
        let line = c.CreateSpriteShapeWithGeometry(&geometry)?;
        line.SetStrokeBrush(&light)?;
        line.SetStrokeThickness(2.0)?;
        line.SetStrokeLineJoin(CompositionStrokeLineJoin::Round)?;
        let lines = c.CreateShapeVisual()?;
        lines.SetRelativeSizeAdjustment(one)?;
        lines.Shapes()?.Append(&line)?;
        body.Children()?.InsertAtTop(&lines)?;

        // The shadow: the same outline, drawn wide and faint several times.
        let window = shadow_window()?;
        let interop: ICompositorDesktopInterop = c.cast()?;
        let target = unsafe { interop.CreateDesktopWindowTarget(window, true)? };
        let shadow_root = c.CreateContainerVisual()?;
        shadow_root.SetRelativeSizeAdjustment(one)?;
        target.SetRoot(&shadow_root)?;
        let mut shadow = Vec::new();
        let soft = c.CreateShapeVisual()?;
        soft.SetRelativeSizeAdjustment(one)?;
        for _ in 0..SHADOW {
            let brush = c.CreateLinearGradientBrush()?;
            brush.SetStartPoint(Vector2 { x: 0.0, y: 0.0 })?;
            brush.SetEndPoint(Vector2 { x: 0.0, y: 1.0 })?;
            let ends = [0.0, 0.8].map(|at| -> windows::core::Result<CompositionColorGradientStop> {
                let s = c.CreateColorGradientStopWithOffsetAndColor(at, clear)?;
                brush.ColorStops()?.Append(&s)?;
                Ok(s)
            });
            let [a, b] = ends;
            let shape = c.CreateSpriteShapeWithGeometry(&geometry)?;
            shape.SetStrokeBrush(&brush)?;
            shape.SetStrokeLineJoin(CompositionStrokeLineJoin::Round)?;
            soft.Shapes()?.Append(&shape)?;
            shadow.push([a?, b?]);
        }
        shadow_root.Children()?.InsertAtTop(&soft)?;
        let edge = stops.try_into().map_err(|_| windows::core::Error::empty())?;
        let n = Notch { geometry, blur, tint, edge, shadow, shade: std::cell::Cell::new((0.0, false)), shadow_root, shadow_window: window.0 as isize, _shadow_target: target, moving: None };
        n.spread(&soft, 1.0)?;
        Ok(n)
    }

    /// How wide the shadow's layers are, at this display scale.
    fn spread(&self, soft: &windows::UI::Composition::ShapeVisual, scale: f32) -> windows::core::Result<()> {
        for (i, shape) in soft.Shapes()?.into_iter().enumerate() {
            let shape: windows::UI::Composition::CompositionSpriteShape = shape.cast()?;
            shape.SetStrokeThickness(2.0 * (i + 1) as f32 * scale)?;
            shape.SetOffset(Vector2 { x: 0.0, y: 0.4 * (i + 1) as f32 * scale })?;
        }
        Ok(())
    }

    fn set_scale(&self, scale: f32) -> windows::core::Result<()> {
        if let Some(v) = self.shadow_root.Children()?.into_iter().next() {
            self.spread(&v.cast()?, scale)?;
        }
        Ok(())
    }

    /// `ms`: how long the colour takes to change (0: at once).
    fn look(&self, c: &Compositor, look: glass::Look, ms: u32) {
        let white = |a: f32| glass::rgba([look.stroke[0], look.stroke[1], look.stroke[2], look.stroke[3] * a]);
        let to = glass::rgba(look.tint);
        let name = HSTRING::from("Color");
        let faded = ms > 0
            && (|| {
                let a = c.CreateColorKeyFrameAnimation()?;
                a.InsertKeyFrame(1.0, to)?;
                a.SetDuration(TimeSpan { duration: ms.min(2000) as i64 * 10_000 })?;
                self.tint.StartAnimation(&name, &a)
            })()
            .is_ok();
        if !faded {
            let _ = self.tint.StopAnimation(&name);
            let _ = self.tint.SetColor(to);
        }
        let _ = self.blur.SetOpacity((look.blur / 24.0).clamp(0.0, 1.0));
        for (s, a) in self.edge.iter().zip([0.0, 0.55, 1.0]) {
            let _ = s.SetColor(white(a));
        }
        self.shaded(look.shadow.clamp(0.0, 1.0), self.shade.get().1);
    }

    /// The shadow's strength. Hanging from the screen's edge it begins faint: a
    /// full one beside the top looked like a box around the notch.
    fn shaded(&self, strength: f32, hangs: bool) {
        self.shade.set((strength, hangs));
        for (i, ends) in self.shadow.iter().enumerate() {
            for (s, part) in ends.iter().zip([if hangs { 0.12 } else { 0.7 }, 1.0]) {
                let _ = s.SetColor(glass::rgba([0.0, 0.0, 0.0, shade(i) * strength * part]));
            }
        }
    }

    /// Go to `to` (physical px): at once, or on a spring that carries on from
    /// where the shape is now with the speed it has.
    fn go(&mut self, c: &Compositor, to: Shape, w: f64, z: f64, animate: bool) -> windows::core::Result<()> {
        if self.shade.get().1 != (to.s > 0.01) {
            self.shaded(self.shade.get().0, to.s > 0.01);
        }
        let now = self.moving.map(|m| m.at(m.since.elapsed().as_secs_f64()));
        let name = HSTRING::from("Path");
        let Some((from, speed)) = now.filter(|_| animate) else {
            self.geometry.StopAnimation(&name)?;
            self.geometry.SetPath(&path(to)?)?;
            let v = to.values();
            self.moving = Some(Move { from: v, speed: [0.0; 6], to: v, since: Instant::now(), w: 1.0, z: 1.0 });
            return Ok(());
        };
        let m = Move { from, speed, to: to.values(), since: Instant::now(), w, z };
        self.moving = Some(m);
        let length = m.length();
        // About 120 key frames a second; the compositor fills in between.
        let frames = ((length * 120.0).ceil() as usize).clamp(6, 120);
        let a = c.CreatePathKeyFrameAnimation()?;
        let straight = c.CreateLinearEasingFunction()?;
        for i in 0..=frames {
            let k = i as f64 / frames as f64;
            let shape = if i == frames { to } else { Shape::of(m.at(k * length).0) };
            a.InsertKeyFrameWithEasingFunction(k as f32, &path(shape)?, &straight)?;
        }
        a.SetDuration(TimeSpan { duration: (length * 1e7) as i64 })?;
        // The value it keeps when the animation is over.
        self.geometry.SetPath(&path(to)?)?;
        self.geometry.StartAnimation(&name, &a)
    }

    /// Keep the shadow's window right behind the notch's, at the same place.
    fn follow(&self, hwnd: isize, visible: bool) {
        let (notch, shadow) = (HWND(hwnd as *mut _), HWND(self.shadow_window as *mut _));
        unsafe {
            if !visible || !IsWindowVisible(notch).as_bool() {
                let _ = ShowWindow(shadow, SW_HIDE);
                return;
            }
            let mut r = RECT::default();
            if GetWindowRect(notch, &mut r).is_ok() {
                let _ = SetWindowPos(shadow, Some(notch), r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOOWNERZORDER);
            }
        }
    }
}

impl Drop for Notch {
    fn drop(&mut self) {
        // On the glass thread, which made the window.
        unsafe {
            let _ = DestroyWindow(HWND(self.shadow_window as *mut _));
        }
    }
}

/// Run `f` with this window's notch on the glass thread (made on first use).
fn with(hwnd: isize, f: impl FnOnce(&Compositor, &mut Notch) -> windows::core::Result<()> + Send + 'static) {
    glass::run(move |st| {
        let done = NOTCHES.with(|all| -> windows::core::Result<()> {
            let mut all = all.borrow_mut();
            let (c, top) = st.host(hwnd)?;
            if let std::collections::hash_map::Entry::Vacant(e) = all.entry(hwnd) {
                e.insert(Notch::new(&c, &top)?);
            }
            match all.get_mut(&hwnd) {
                Some(n) => f(&c, n),
                None => Ok(()),
            }
        });
        if let Err(e) = done {
            uis_restore::log::line("app", &format!("notch: {e}"));
        }
    });
}

// --------------------------------------------------------------- commands

fn only_notch(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label().starts_with("notch-") { Ok(()) } else { Err("not the notch".into()) }
}

/// Move the glass to `shape` (CSS px of this window) on a spring of rate `w`
/// and damping `z`, or at once.
#[tauri::command]
pub async fn notch_shape(window: tauri::WebviewWindow, shape: Shape, w: f64, z: f64, animate: bool) -> Result<(), String> {
    only_notch(&window)?;
    let (hwnd, scale) = (glass::hwnd_of(&window)?, glass::scale_of(&window));
    let to = shape.scaled(scale);
    let (w, z) = (w.clamp(1.0, 200.0), z.clamp(0.3, 1.0));
    with(hwnd, move |c, n| {
        n.set_scale(scale as f32)?;
        n.go(c, to, w, z, animate)?;
        n.follow(hwnd, true);
        Ok(())
    });
    Ok(())
}

/// Tint, edge light, blur and shadow of the notch's glass.
#[tauri::command]
pub async fn notch_look(window: tauri::WebviewWindow, look: glass::Look, ms: Option<u32>) -> Result<(), String> {
    only_notch(&window)?;
    let hwnd = glass::hwnd_of(&window)?;
    let look = glass::contrast(look, glass::high_contrast());
    let ms = ms.unwrap_or(0);
    with(hwnd, move |c, n| {
        n.look(c, look, ms);
        Ok(())
    });
    Ok(())
}

/// What takes clicks: exactly these shapes. None: every click goes through.
#[tauri::command]
pub fn notch_hit(window: tauri::WebviewWindow, shapes: Vec<Shape>) -> Result<(), String> {
    only_notch(&window)?;
    let hwnd = HWND(glass::hwnd_of(&window)? as *mut _);
    let scale = glass::scale_of(&window);
    unsafe {
        let all = CreateRectRgn(0, 0, 0, 0);
        for shape in shapes {
            // More all round, so the region's hard edge never cuts the smooth
            // one: Windows leaves the last row and column out, and the corners
            // lie on whole pixels, so a pixel to each side comes with it.
            let points: Vec<POINT> = outline(grown(shape.scaled(scale), 0.75))
                .into_iter()
                .map(|(x, y)| POINT { x: x.round() as i32, y: y.round() as i32 })
                .collect();
            let one = CreatePolygonRgn(&points, WINDING);
            for (dx, dy) in [(-1, 0), (2, 0), (-1, -1), (0, 2)] {
                OffsetRgn(one, dx, dy);
                CombineRgn(Some(all), Some(all), Some(one), RGN_OR);
            }
            let _ = DeleteObject(one.into());
        }
        // On success the system owns the region.
        if SetWindowRgn(hwnd, Some(all), true) == 0 {
            let _ = DeleteObject(all.into());
            return Err("SetWindowRgn failed".into());
        }
    }
    Ok(())
}

fn grown(s: Shape, by: f64) -> Shape {
    let top = if s.s > 0.0 { 0.0 } else { by };
    Shape { y: s.y - top, w: s.w + 2.0 * by, h: s.h + by + top, r: s.r + by, ..s }
}

/// The window that had the keyboard before a field in the notch took it.
static BEFORE: std::sync::Mutex<Option<isize>> = std::sync::Mutex::new(None);

/// The notch and the side panel never take the keyboard by themselves. A click
/// on one of their text fields does; leaving the field gives it back to the window that had it.
#[tauri::command]
pub fn notch_keyboard(window: tauri::WebviewWindow, on: bool) -> Result<(), String> {
    if !window.label().starts_with("side-") {
        only_notch(&window)?;
    }
    let own = HWND(glass::hwnd_of(&window)? as *mut _);
    let mut before = BEFORE.lock().unwrap_or_else(|e| e.into_inner());
    unsafe {
        let front = GetForegroundWindow();
        if on {
            if front != own {
                *before = Some(front.0 as isize);
                let _ = SetForegroundWindow(own);
            }
        } else if let Some(h) = before.take() {
            // Only if it is still ours: the person may have clicked elsewhere.
            let h = HWND(h as *mut _);
            if front == own && IsWindow(Some(h)).as_bool() {
                let _ = SetForegroundWindow(h);
            }
        }
    }
    drop(before);
    if on { window.set_focus().map_err(|e| e.to_string()) } else { Ok(()) }
}

/// A full-screen app opened or closed: the shadow goes and comes with the notch.
pub fn show_shadow(hwnd: isize, visible: bool) {
    glass::run(move |_| {
        NOTCHES.with(|all| {
            if let Some(n) = all.borrow().get(&hwnd) {
                n.follow(hwnd, visible);
            }
        });
    });
}

/// The notch's window is going away: its glass and its shadow go too.
pub fn forget(window: &tauri::WebviewWindow) {
    if let Ok(hwnd) = glass::hwnd_of(window) {
        glass::run(move |_| {
            NOTCHES.with(|all| drop(all.borrow_mut().remove(&hwnd)));
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CLOSED: Shape = Shape { cx: 300.0, y: 0.0, w: 148.0, h: 30.0, r: 17.0, s: 12.0 };
    const OPEN: Shape = Shape { cx: 300.0, y: 0.0, w: 560.0, h: 260.0, r: 28.0, s: 12.0 };
    const PILL: Shape = Shape { cx: 300.0, y: 8.0, w: 148.0, h: 30.0, r: 15.0, s: 0.0 };

    fn bounds(p: &[(f64, f64)]) -> [f64; 4] {
        p.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |b, &(x, y)| [b[0].min(x), b[1].min(y), b[2].max(x), b[3].max(y)])
    }

    #[test]
    fn an_attached_notch_spreads_into_the_screen_edge() {
        let p = outline(CLOSED);
        let b = bounds(&p);
        assert_eq!([b[0], b[1], b[3]], [300.0 - 74.0 - 12.0, -OVER, 30.0]);
        assert!((b[2] - (300.0 + 74.0 + 12.0)).abs() < 1e-9);
        // The curve is hollow: its middle lies on a circle around the outer corner.
        let (x, y) = p[1 + STEPS / 2];
        assert!((((x - 214.0).powi(2) + (y - 12.0).powi(2)).sqrt() - 12.0).abs() < 1e-9);
    }

    #[test]
    fn a_floating_one_is_a_pill_with_round_ends() {
        let p = outline(PILL);
        assert_eq!(bounds(&p), [226.0, 8.0, 374.0, 38.0]);
        assert!(p.iter().filter(|(x, _)| *x < 241.0).all(|(x, y)| (((x - 241.0).powi(2) + (y - 23.0).powi(2)).sqrt() - 15.0).abs() < 1e-6));
    }

    #[test]
    fn every_shape_has_the_same_points_and_is_symmetric() {
        for s in [CLOSED, OPEN, PILL, Shape { w: 0.0, h: 0.0, ..OPEN }, Shape { y: -40.0, ..CLOSED }] {
            let p = outline(s);
            assert_eq!(p.len(), 4 * (STEPS + 1) + 2);
            for (a, b) in p.iter().zip(p.iter().rev()) {
                assert!((a.0 + b.0 - 2.0 * s.cx).abs() < 1e-9 && (a.1 - b.1).abs() < 1e-9);
            }
            assert!(p.iter().all(|(x, y)| x.is_finite() && y.is_finite()));
        }
    }

    #[test]
    fn opening_peaks_at_240_ms_one_percent_over_and_closing_never_goes_past() {
        let x = |t: f64| spring(0.0, 0.0, 1.0, t, 22.9, 0.82).0;
        let (at, peak) = (0..600).map(|i| (i as f64 / 1000.0, x(i as f64 / 1000.0))).fold((0.0, 0.0), |m, p| if p.1 > m.1 { p } else { m });
        assert!((0.230..0.250).contains(&at) && (1.005..1.02).contains(&peak), "{at} {peak}");
        assert!((0..600).all(|i| spring(0.0, 0.0, 1.0, i as f64 / 1000.0, 30.0, 1.0).0 <= 1.0));
    }

    #[test]
    fn an_interrupted_movement_keeps_its_place_and_speed() {
        let m = Move { from: CLOSED.values(), speed: [0.0; 6], to: OPEN.values(), since: Instant::now(), w: 22.9, z: 0.82 };
        let (x, v) = m.at(0.08);
        let back = Move { from: x, speed: v, to: CLOSED.values(), since: Instant::now(), w: 30.0, z: 1.0 };
        let (x2, v2) = back.at(0.0);
        for i in 0..6 {
            assert!((x[i] - x2[i]).abs() < 1e-9 && (v[i] - v2[i]).abs() < 1e-6);
        }
        // And both end where they should, within the time played.
        for m in [m, back] {
            let end = m.at(m.length()).0;
            assert!((0..6).all(|i| (end[i] - m.to[i]).abs() < 1.0), "{end:?}");
        }
    }

    #[test]
    fn the_clickable_area_stays_inside_one_pixel_of_the_shape() {
        for s in [CLOSED, OPEN, PILL] {
            let (a, b) = (bounds(&outline(s)), bounds(&outline(grown(s, 0.75))));
            assert!((0..4).all(|i| (a[i] - b[i]).abs() <= 1.0), "{a:?} {b:?}");
            assert!(b[1] >= a[1] - 0.75);
        }
    }
}
