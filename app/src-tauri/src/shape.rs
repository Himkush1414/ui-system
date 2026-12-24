//! The one corner of the whole app: a superellipse of exponent 2.5 that begins
//! 1.2 radii from the corner and passes where a circle of the radius would
//! (lib/shape.ts and `soft-*` in styles.css are the same for the pages). The
//! notch's outline and every pane of glass are drawn with it.
//!
//! Windows' composition has rounded rectangles with circular corners only, so
//! the outline is handed over as a path: many short straight pieces, each less
//! than a tenth of a pixel from the curve.
//!
//! `GeometrySource` (handing a Direct2D geometry to the compositor) is adapted
//! from the windows-rs samples (MIT/Apache-2.0).

use std::cell::Cell;

use windows::core::{implement, Interface, Ref};
use windows::Foundation::Numerics::Vector2;
use windows::Graphics::{IGeometrySource2D, IGeometrySource2D_Impl};
use windows::Win32::Graphics::Direct2D::Common::{D2D1_FIGURE_BEGIN_FILLED, D2D1_FIGURE_END_CLOSED};
use windows::Win32::Graphics::Direct2D::{D2D1CreateFactory, ID2D1Factory, ID2D1Geometry, D2D1_FACTORY_TYPE_MULTI_THREADED};
use windows::Win32::System::WinRT::Graphics::Direct2D::{IGeometrySource2DInterop, IGeometrySource2DInterop_Impl};
use windows::UI::Composition::{CompositionPath, CompositionPathGeometry, Compositor};

/// How far along its side a corner begins, in radii.
pub const REACH: f64 = 1.2;

/// A corner of radius `r` with `room` to begin in: how far it reaches, and its
/// exponent. Without room for more it is a plain circle (a pill stays a pill).
pub fn corner_of(r: f64, room: f64) -> (f64, f64) {
    let r = r.min(room);
    let reach = (r * REACH).min(room);
    (reach, if r > 0.0 { 2.0 + 0.5 * (reach / r - 1.0) / (REACH - 1.0) } else { 2.0 })
}

/// Step `i` of `steps` around a corner: how far it still is along each side, 1
/// to 0 and 0 to 1.
pub fn corner_at(n: f64, i: usize, steps: usize) -> (f64, f64) {
    let a = std::f64::consts::FRAC_PI_2 * i as f64 / steps as f64;
    (1.0 - a.sin().max(0.0).powf(2.0 / n), 1.0 - a.cos().max(0.0).powf(2.0 / n))
}

/// A box with soft corners, clockwise from the left end of its top edge.
pub fn soft_rect(x: f64, y: f64, w: f64, h: f64, r: f64) -> Vec<(f64, f64)> {
    let (reach, n) = corner_of(r.max(0.0), (w / 2.0).min(h / 2.0).max(0.0));
    if reach < 0.05 {
        return vec![(x, y), (x + w, y), (x + w, y + h), (x, y + h)];
    }
    // The error of a straight piece goes with the root of its corner.
    let steps = (reach.sqrt() * 3.0).ceil().clamp(6.0, 36.0) as usize;
    let c: Vec<(f64, f64)> = (0..=steps).map(|i| corner_at(n, i, steps)).map(|(a, b)| (reach * a, reach * b)).collect();
    let mut out = Vec::with_capacity(4 * c.len());
    out.extend(c.iter().rev().map(|&(a, b)| (x + a, y + b)));
    out.extend(c.iter().map(|&(a, b)| (x + w - a, y + b)));
    out.extend(c.iter().rev().map(|&(a, b)| (x + w - a, y + h - b)));
    out.extend(c.iter().map(|&(a, b)| (x + a, y + h - b)));
    out
}

/// Hands a closed polygon to the compositor (CompositionPath asks for this
/// pair of interfaces); rebuilt on whichever factory it brings.
#[implement(IGeometrySource2D, IGeometrySource2DInterop)]
struct GeometrySource {
    geometry: ID2D1Geometry,
    points: Vec<Vector2>,
}

impl IGeometrySource2D_Impl for GeometrySource_Impl {}

impl IGeometrySource2DInterop_Impl for GeometrySource_Impl {
    fn GetGeometry(&self) -> windows::core::Result<ID2D1Geometry> {
        Ok(self.geometry.clone())
    }
    fn TryGetGeometryUsingFactory(&self, factory: Ref<ID2D1Factory>) -> windows::core::Result<ID2D1Geometry> {
        polygon(factory.ok()?, &self.points)
    }
}

fn polygon(factory: &ID2D1Factory, points: &[Vector2]) -> windows::core::Result<ID2D1Geometry> {
    let (first, rest) = points.split_first().ok_or_else(windows::core::Error::empty)?;
    unsafe {
        let geometry = factory.CreatePathGeometry()?;
        let sink = geometry.Open()?;
        sink.BeginFigure(*first, D2D1_FIGURE_BEGIN_FILLED);
        sink.AddLines(rest);
        sink.EndFigure(D2D1_FIGURE_END_CLOSED);
        sink.Close()?;
        geometry.cast()
    }
}

thread_local! {
    /// Made once; only the glass thread draws.
    static FACTORY: std::cell::OnceCell<ID2D1Factory> = const { std::cell::OnceCell::new() };
}

pub fn path(points: &[(f64, f64)]) -> windows::core::Result<CompositionPath> {
    let factory = FACTORY.with(|f| match f.get() {
        Some(x) => Ok::<_, windows::core::Error>(x.clone()),
        None => Ok(f.get_or_init(|| unsafe { D2D1CreateFactory(D2D1_FACTORY_TYPE_MULTI_THREADED, None) }.expect("Direct2D")).clone()),
    })?;
    let points: Vec<Vector2> = points.iter().map(|&(x, y)| Vector2 { x: x as f32, y: y as f32 }).collect();
    let source: IGeometrySource2D = GeometrySource { geometry: polygon(&factory, &points)?, points }.into();
    CompositionPath::Create(&source)
}

/// The geometry of a box with soft corners, drawn again only when it changed.
pub struct Soft {
    pub geometry: CompositionPathGeometry,
    was: Cell<[f32; 5]>,
}

impl Soft {
    pub fn new(c: &Compositor) -> windows::core::Result<Soft> {
        Ok(Soft { geometry: c.CreatePathGeometry()?, was: Cell::new([f32::NAN; 5]) })
    }
    pub fn set(&self, x: f32, y: f32, w: f32, h: f32, r: f32) -> windows::core::Result<()> {
        let now = [x, y, w.max(0.0), h.max(0.0), r.max(0.0)];
        if self.was.get() == now {
            return Ok(());
        }
        let [x, y, w, h, r] = now.map(f64::from);
        self.geometry.SetPath(&path(&soft_rect(x, y, w, h, r))?)?;
        self.was.set(now);
        Ok(())
    }
}

/// A box on whole pixels: each edge goes to the nearest one, so what is beside
/// it stays beside it.
pub fn snap(x: f64, y: f64, w: f64, h: f64) -> [f32; 4] {
    let (l, t) = (x.round(), y.round());
    [l as f32, t as f32, ((x + w).round() - l).max(0.0) as f32, ((y + h).round() - t).max(0.0) as f32]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_soft_box() {
        for (w, h, r) in [(300.0, 80.0, 20.0), (300.0, 80.0, 40.0), (12.0, 12.0, 3.0), (900.0, 600.0, 28.0), (50.0, 20.0, 99.0)] {
            let p = soft_rect(10.0, 5.0, w, h, r);
            // Inside its box, touching all four sides, the same mirrored.
            assert!(p.iter().all(|&(x, y)| (10.0..=10.0 + w).contains(&x) && (5.0..=5.0 + h).contains(&y)), "{w}x{h}");
            for side in [p.iter().map(|q| q.0 - 10.0).fold(9.0, f64::min), p.iter().map(|q| 10.0 + w - q.0).fold(9.0, f64::min), p.iter().map(|q| q.1 - 5.0).fold(9.0, f64::min), p.iter().map(|q| 5.0 + h - q.1).fold(9.0, f64::min)] {
                assert!(side.abs() < 1e-9);
            }
            for &(x, y) in &p {
                let there = |a: f64, b: f64| p.iter().any(|q| (q.0 - a).abs() < 1e-6 && (q.1 - b).abs() < 1e-6);
                assert!(there(20.0 + w - x, y) && there(x, 10.0 + h - y));
            }
            // Round it goes, once: no step back, no jump longer than a side.
            let area: f64 = (0..p.len()).map(|i| { let (a, b) = (p[i], p[(i + 1) % p.len()]); a.0 * b.1 - b.0 * a.1 }).sum::<f64>() / 2.0;
            assert!(area > 0.75 * w * h && area <= w * h, "{area} of {}", w * h);
            let turns = (0..p.len()).filter(|&i| { let (a, b, c) = (p[i], p[(i + 1) % p.len()], p[(i + 2) % p.len()]); (b.0 - a.0) * (c.1 - b.1) - (b.1 - a.1) * (c.0 - b.0) < -1e-6 }).count();
            assert_eq!(turns, 0, "it bends the wrong way");
        }
    }

    #[test]
    fn it_passes_where_the_circle_would() {
        let p = soft_rect(0.0, 0.0, 400.0, 400.0, 40.0);
        let near = p.iter().map(|&(x, y)| x + y).fold(f64::MAX, f64::min);
        let circle = 2.0 * 40.0 * (1.0 - std::f64::consts::FRAC_1_SQRT_2);
        assert!((near - circle).abs() < 1.0, "{near} and {circle}");
    }

    #[test]
    fn whole_pixels() {
        assert_eq!(snap(10.4, 9.6, 100.3, 50.0), [10.0, 10.0, 101.0, 50.0]);
        let (a, b) = (snap(0.0, 0.0, 10.5, 1.0), snap(10.5, 0.0, 10.5, 1.0));
        assert_eq!(a[0] + a[2], b[0]);
    }
}
