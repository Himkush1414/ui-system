//! Draws our own moving backgrounds (scenes.hlsl) with Direct3D 11: into a
//! picture (thumbnails, the still for the lock screen, tests) or into a swap
//! chain a composition visual shows.

use windows::Win32::Foundation::HMODULE;
use windows::Win32::Graphics::Direct3D::*;
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dxgi::Common::*;
use windows::Win32::Graphics::Dxgi::*;
use windows::core::{Interface, Result};

pub const NAMES: [&str; 5] = ["aurora", "silk", "waves", "drift", "mist"];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Look {
    pub scene: usize,
    pub colors: [[f32; 3]; 3],
    pub light: bool,
}

impl Look {
    /// "#rrggbb"; anything else keeps the scene's own colour.
    pub fn new(name: &str, colors: &[String], light: bool) -> Option<Look> {
        let scene = NAMES.iter().position(|n| *n == name)?;
        let mut c = OWN[scene];
        for (i, t) in colors.iter().take(3).enumerate() {
            if let Some(v) = hex(t) {
                c[i] = v;
            }
        }
        Some(Look { scene, colors: c, light })
    }
}

/// Each scene's own colours as "#rrggbb", for Settings.
pub fn own_colours() -> serde_json::Value {
    let hex = |c: &[f32; 3]| format!("#{:02x}{:02x}{:02x}", (c[0] * 255.0) as u8, (c[1] * 255.0) as u8, (c[2] * 255.0) as u8);
    NAMES.iter().zip(OWN).map(|(n, c)| (n.to_string(), serde_json::json!(c.iter().map(hex).collect::<Vec<_>>()))).collect::<serde_json::Map<_, _>>().into()
}

/// Each scene's own three colours.
const OWN: [[[f32; 3]; 3]; 5] = [
    [[0.16, 0.92, 0.66], [0.33, 0.44, 0.98], [0.78, 0.30, 0.90]],
    [[0.36, 0.24, 0.92], [0.94, 0.33, 0.62], [0.99, 0.62, 0.38]],
    [[0.10, 0.20, 0.52], [0.30, 0.36, 0.86], [0.98, 0.56, 0.48]],
    [[0.24, 0.62, 0.98], [0.56, 0.36, 0.96], [0.98, 0.62, 0.42]],
    [[0.38, 0.28, 0.96], [0.12, 0.70, 0.90], [0.96, 0.38, 0.64]],
];

fn hex(t: &str) -> Option<[f32; 3]> {
    let v = t.strip_prefix('#').filter(|v| v.len() == 6).and_then(|v| u32::from_str_radix(v, 16).ok())?;
    Some([(v >> 16 & 255) as f32 / 255.0, (v >> 8 & 255) as f32 / 255.0, (v & 255) as f32 / 255.0])
}

pub struct Painter {
    pub device: ID3D11Device,
    context: ID3D11DeviceContext,
    vertex: ID3D11VertexShader,
    pixel: [Option<ID3D11PixelShader>; 5],
    constants: ID3D11Buffer,
}

/// Compiled ahead of time (compiling takes seconds). After changing
/// scenes.hlsl: `cargo test -p ui-system compile_scenes -- --ignored`; a test
/// fails while they do not belong to the source.
const VERTEX: &[u8] = include_bytes!("compiled/vertex.cso");
const PIXEL: [&[u8]; 5] = [
    include_bytes!("compiled/aurora.cso"),
    include_bytes!("compiled/silk.cso"),
    include_bytes!("compiled/waves.cso"),
    include_bytes!("compiled/drift.cso"),
    include_bytes!("compiled/mist.cso"),
];

impl Painter {
    pub fn new() -> Result<Painter> {
        let mut found = None;
        // The graphics chip, or Windows' software renderer where there is none.
        for kind in [D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_WARP] {
            let (mut d, mut c) = (None, None);
            let r = unsafe { D3D11CreateDevice(None, kind, HMODULE::default(), D3D11_CREATE_DEVICE_BGRA_SUPPORT, Some(&[D3D_FEATURE_LEVEL_11_0]), D3D11_SDK_VERSION, Some(&mut d), None, Some(&mut c)) };
            if r.is_ok() {
                found = d.zip(c);
                break;
            }
        }
        let (device, context) = found.ok_or_else(windows::core::Error::from_thread)?;
        let mut vertex = None;
        let mut constants = None;
        unsafe {
            device.CreateVertexShader(VERTEX, None, Some(&mut vertex))?;
            let d = D3D11_BUFFER_DESC { ByteWidth: 64, Usage: D3D11_USAGE_DEFAULT, BindFlags: D3D11_BIND_CONSTANT_BUFFER.0 as u32, ..Default::default() };
            device.CreateBuffer(&d, None, Some(&mut constants))?;
        }
        Ok(Painter { device, context, vertex: vertex.unwrap(), pixel: Default::default(), constants: constants.unwrap() })
    }

    fn draw(&mut self, target: &ID3D11Texture2D, look: &Look, t: f32) -> Result<()> {
        if self.pixel[look.scene].is_none() {
            unsafe { self.device.CreatePixelShader(PIXEL[look.scene], None, Some(&mut self.pixel[look.scene]))? };
        }
        unsafe {
            let mut d = D3D11_TEXTURE2D_DESC::default();
            target.GetDesc(&mut d);
            let mut view = None;
            self.device.CreateRenderTargetView(target, None, Some(&mut view))?;
            let (w, h) = (d.Width as f32, d.Height as f32);
            let c = look.colors;
            #[rustfmt::skip]
            let data: [f32; 16] = [w, h, t, look.light as u32 as f32,
                c[0][0], c[0][1], c[0][2], 1.0, c[1][0], c[1][1], c[1][2], 1.0, c[2][0], c[2][1], c[2][2], 1.0];
            let x = &self.context;
            x.UpdateSubresource(&self.constants, 0, None, data.as_ptr() as *const _, 0, 0);
            x.RSSetViewports(Some(&[D3D11_VIEWPORT { Width: w, Height: h, MaxDepth: 1.0, ..Default::default() }]));
            x.IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
            x.VSSetShader(&self.vertex, None);
            x.PSSetShader(self.pixel[look.scene].as_ref().unwrap(), None);
            x.PSSetConstantBuffers(0, Some(&[Some(self.constants.clone())]));
            x.OMSetRenderTargets(Some(&[view]), None);
            x.Draw(3, 0);
            x.OMSetRenderTargets(None, None);
        }
        Ok(())
    }

    /// One moment as RGBA pixels.
    pub fn picture(&mut self, look: &Look, t: f32, width: u32, height: u32) -> Result<Vec<u8>> {
        let mut d = D3D11_TEXTURE2D_DESC {
            Width: width,
            Height: height,
            MipLevels: 1,
            ArraySize: 1,
            Format: DXGI_FORMAT_R8G8B8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
            Usage: D3D11_USAGE_DEFAULT,
            BindFlags: D3D11_BIND_RENDER_TARGET.0 as u32,
            ..Default::default()
        };
        unsafe {
            let (mut tex, mut read) = (None, None);
            self.device.CreateTexture2D(&d, None, Some(&mut tex))?;
            d.Usage = D3D11_USAGE_STAGING;
            d.BindFlags = 0;
            d.CPUAccessFlags = D3D11_CPU_ACCESS_READ.0 as u32;
            self.device.CreateTexture2D(&d, None, Some(&mut read))?;
            let (tex, read) = (tex.unwrap(), read.unwrap());
            self.draw(&tex, look, t)?;
            self.context.CopyResource(&read, &tex);
            let mut m = D3D11_MAPPED_SUBRESOURCE::default();
            self.context.Map(&read, 0, D3D11_MAP_READ, 0, Some(&mut m))?;
            let mut out = Vec::with_capacity((width * height * 4) as usize);
            for y in 0..height {
                out.extend_from_slice(std::slice::from_raw_parts((m.pData as *const u8).add((y * m.RowPitch) as usize), (width * 4) as usize));
            }
            self.context.Unmap(&read, 0);
            Ok(out)
        }
    }

    /// A swap chain for a composition visual.
    pub fn chain(&self, width: u32, height: u32) -> Result<IDXGISwapChain1> {
        let d = DXGI_SWAP_CHAIN_DESC1 {
            Width: width.max(1),
            Height: height.max(1),
            Format: DXGI_FORMAT_B8G8R8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
            BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT,
            BufferCount: 2,
            Scaling: DXGI_SCALING_STRETCH,
            SwapEffect: DXGI_SWAP_EFFECT_FLIP_DISCARD,
            AlphaMode: DXGI_ALPHA_MODE_IGNORE,
            ..Default::default()
        };
        unsafe {
            let dx: IDXGIDevice1 = self.device.cast()?;
            let _ = dx.SetMaximumFrameLatency(1);
            let f: IDXGIFactory2 = dx.GetAdapter()?.GetParent()?;
            f.CreateSwapChainForComposition(&self.device, &d, None)
        }
    }

    pub fn present(&mut self, chain: &IDXGISwapChain1, look: &Look, t: f32) -> Result<()> {
        unsafe {
            let back: ID3D11Texture2D = chain.GetBuffer(0)?;
            self.draw(&back, look, t)?;
            chain.Present(0, DXGI_PRESENT(0)).ok()
        }
    }
}

/// PNG of one moment.
pub fn png(look: &Look, t: f32, width: u32, height: u32) -> std::result::Result<Vec<u8>, String> {
    let px = Painter::new().and_then(|mut p| p.picture(look, t, width, height)).map_err(|e| e.message())?;
    let mut out = Vec::new();
    let mut e = png::Encoder::new(&mut out, width, height);
    e.set_color(png::ColorType::Rgba);
    e.set_depth(png::BitDepth::Eight);
    e.write_header().and_then(|mut w| w.write_image_data(&px)).map_err(|e| e.to_string())?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::Graphics::Direct3D::Fxc::{D3DCompile, D3DCOMPILE_OPTIMIZATION_LEVEL3};
    use windows::core::{s, PCSTR};

    const CODE: &str = include_str!("scenes.hlsl");

    /// A fingerprint of the source (FNV-1a), whatever the line ends.
    fn mark() -> String {
        format!("{:016x}", CODE.bytes().filter(|b| *b != b'\r').fold(0xcbf29ce484222325u64, |h, b| (h ^ b as u64).wrapping_mul(0x100000001b3)))
    }

    fn compile(entry: PCSTR, target: PCSTR, scene: usize) -> Vec<u8> {
        let value = format!("{scene}\0");
        let defines = [D3D_SHADER_MACRO { Name: s!("SCENE"), Definition: PCSTR(value.as_ptr()) }, D3D_SHADER_MACRO::default()];
        let (mut code, mut errors) = (None, None);
        unsafe {
            let r = D3DCompile(CODE.as_ptr() as *const _, CODE.len(), s!("scenes"), Some(defines.as_ptr()), None, entry, target, D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &mut code, Some(&mut errors));
            let bytes = |b: windows::Win32::Graphics::Direct3D::ID3DBlob| std::slice::from_raw_parts(b.GetBufferPointer() as *const u8, b.GetBufferSize()).to_vec();
            if r.is_err() {
                panic!("{}", String::from_utf8_lossy(&errors.map(bytes).unwrap_or_default()));
            }
            bytes(code.unwrap())
        }
    }

    #[test]
    #[ignore]
    fn compile_scenes() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src/wallpaper/compiled");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("vertex.cso"), compile(s!("vs"), s!("vs_4_0"), 0)).unwrap();
        for (i, n) in NAMES.iter().enumerate() {
            std::fs::write(dir.join(format!("{n}.cso")), compile(s!("ps"), s!("ps_5_0"), i)).unwrap();
        }
        std::fs::write(dir.join("source.txt"), mark()).unwrap();
    }

    #[test]
    fn the_compiled_scenes_belong_to_the_source() {
        assert_eq!(include_str!("compiled/source.txt"), mark(), "scenes.hlsl changed: cargo test -p ui-system compile_scenes -- --ignored");
    }

    fn stats(px: &[u8]) -> (f64, f64) {
        let l: Vec<f64> = px.chunks(4).map(|c| 0.2126 * c[0] as f64 + 0.7152 * c[1] as f64 + 0.0722 * c[2] as f64).collect();
        let m = l.iter().sum::<f64>() / l.len() as f64;
        (m, (l.iter().map(|v| (v - m).powi(2)).sum::<f64>() / l.len() as f64).sqrt())
    }

    fn far(a: &[u8], b: &[u8]) -> f64 {
        a.iter().zip(b).map(|(x, y)| x.abs_diff(*y) as f64).sum::<f64>() / a.len() as f64
    }

    /// Every scene, off screen: it draws something, moves slowly and without
    /// jumps, and is the same picture on a wide and on a tall screen.
    #[test]
    fn scenes_draw_and_move_smoothly() {
        let mut p = Painter::new().expect("a renderer");
        for name in NAMES {
            for light in [false, true] {
                let look = Look::new(name, &[], light).unwrap();
                let at = |p: &mut Painter, t: f32| p.picture(&look, t, 320, 180).unwrap();
                let first = at(&mut p, 40.0);
                let (mean, spread) = stats(&first);
                assert!(spread > 4.0, "{name}: nearly one colour ({spread:.1})");
                assert!(if light { mean > 100.0 } else { mean < 150.0 }, "{name} light={light}: brightness {mean:.0}");
                // One frame at 30 fps barely changes; 20 seconds clearly do.
                let next = far(&first, &at(&mut p, 40.0 + 1.0 / 30.0));
                let later = far(&first, &at(&mut p, 60.0));
                assert!(next < 1.2, "{name}: jumps between frames ({next:.2})");
                assert!(later > 0.8 && later > next * 2.0, "{name}: stands still ({later:.2})");
                // Hours later it still moves in small steps.
                let late = far(&at(&mut p, 9000.0), &at(&mut p, 9000.0 + 1.0 / 30.0));
                assert!(late < 1.2, "{name}: rough after hours ({late:.2})");
            }
        }
        assert!(p.picture(&Look::new("waves", &[], false).unwrap(), 1.0, 200, 400).is_ok());
    }

    #[test]
    fn colours_are_read_or_kept() {
        let l = Look::new("mist", &["#ff0000".into(), "red".into()], false).unwrap();
        assert_eq!((l.colors[0], l.colors[1]), ([1.0, 0.0, 0.0], OWN[4][1]));
        assert!(Look::new("nothing", &[], false).is_none());
    }

    /// Pictures to look at: `UIS_SHOTS=<folder> cargo test scene_pictures -- --ignored`.
    #[test]
    #[ignore]
    fn scene_pictures() {
        let dir = std::path::PathBuf::from(std::env::var("UIS_SHOTS").expect("UIS_SHOTS"));
        for name in NAMES {
            for light in [false, true] {
                let look = Look::new(name, &[], light).unwrap();
                std::fs::write(dir.join(format!("{name}-{}.png", if light { "light" } else { "dark" })), png(&look, 47.0, 1280, 720).unwrap()).unwrap();
            }
        }
    }
}
