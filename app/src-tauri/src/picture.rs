//! Pictures from and for the clipboard, in memory: a bitmap (CF_DIB) or a PNG
//! to plain pixels and back, and small ones for the history's cards.

const HEADER: usize = 40;
const MOST_PIXELS: u64 = 64_000_000;

/// Rows from the top, four bytes a pixel.
#[derive(Clone, Debug, PartialEq)]
pub struct Rgba {
    pub w: u32,
    pub h: u32,
    pub px: Vec<u8>,
}

pub fn is_png(b: &[u8]) -> bool {
    b.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A])
}

/// One web address and nothing else.
pub fn is_link(t: &str) -> bool {
    let t = t.trim();
    (t.starts_with("https://") || t.starts_with("http://")) && t.len() < 2048 && !t.contains(char::is_whitespace) && t.len() > 10
}

pub fn from_png(b: &[u8]) -> Option<Rgba> {
    let mut d = png::Decoder::new(std::io::Cursor::new(b));
    d.set_transformations(png::Transformations::normalize_to_color8() | png::Transformations::ALPHA);
    let mut r = d.read_info().ok()?;
    let (w, h) = (r.info().width, r.info().height);
    if w as u64 * h as u64 > MOST_PIXELS {
        return None;
    }
    let mut buf = vec![0; r.output_buffer_size()?];
    let f = r.next_frame(&mut buf).ok()?;
    buf.truncate(f.buffer_size());
    let px = match f.color_type {
        png::ColorType::Rgba => buf,
        png::ColorType::GrayscaleAlpha => buf.chunks_exact(2).flat_map(|c| [c[0], c[0], c[0], c[1]]).collect(),
        png::ColorType::Rgb => buf.chunks_exact(3).flat_map(|c| [c[0], c[1], c[2], 255]).collect(),
        _ => return None,
    };
    (px.len() == w as usize * h as usize * 4).then_some(Rgba { w, h, px })
}

pub fn to_png(p: &Rgba) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let mut e = png::Encoder::new(&mut out, p.w, p.h);
    e.set_color(png::ColorType::Rgba);
    e.set_depth(png::BitDepth::Eight);
    e.set_compression(png::Compression::Fast);
    e.write_header().ok()?.write_image_data(&p.px).ok()?;
    Some(out)
}

/// A bitmap of 24 or 32 bits a pixel, as screenshots and drawing apps copy.
pub fn from_dib(d: &[u8]) -> Option<Rgba> {
    let u32_at = |at: usize| Some(u32::from_le_bytes(d.get(at..at + 4)?.try_into().ok()?));
    let header = u32_at(0)? as usize;
    if !(HEADER..=1024).contains(&header) {
        return None;
    }
    let (w, h) = (u32_at(4)? as i32, u32_at(8)? as i32);
    let bits = u16::from_le_bytes(d.get(14..16)?.try_into().ok()?) as usize;
    let compression = u32_at(16)?;
    let (cols, rows) = (u32::try_from(w).ok()?, h.unsigned_abs());
    if cols == 0 || rows == 0 || cols as u64 * rows as u64 > MOST_PIXELS || !matches!((bits, compression), (24 | 32, 0) | (32, 3)) {
        return None;
    }
    // Which bits are red, green and blue: written after a short header, inside a long one.
    let masks = if compression == 3 { [u32_at(40)?, u32_at(44)?, u32_at(48)?] } else { [0xff0000, 0xff00, 0xff] };
    if masks.iter().any(|m| m.count_ones() != 8 || (m >> m.trailing_zeros()) != 255) {
        return None;
    }
    let start = header + if compression == 3 && header == HEADER { 12 } else { 0 } + u32_at(32)? as usize * 4;
    let (cols, rows) = (cols as usize, rows as usize);
    let stride = (cols * bits).div_ceil(32) * 4;
    let data = d.get(start..start.checked_add(stride * rows)?)?;
    let mut px = Vec::with_capacity(cols * rows * 4);
    for y in 0..rows {
        let row = &data[stride * if h > 0 { rows - 1 - y } else { y }..][..stride];
        for c in row.chunks_exact(bits / 8).take(cols) {
            let v = u32::from_le_bytes([c[0], c[1], c[2], *c.get(3).unwrap_or(&255)]);
            px.extend(masks.map(|m| ((v & m) >> m.trailing_zeros()) as u8));
            px.push((v >> 24) as u8);
        }
    }
    // Most apps leave the fourth byte empty: that is not "see-through".
    if px.chunks_exact(4).all(|p| p[3] == 0) {
        px.chunks_exact_mut(4).for_each(|p| p[3] = 255);
    }
    Some(Rgba { w: cols as u32, h: rows as u32, px })
}

/// A 32 bit bitmap (CF_DIB), rows from the bottom.
pub fn to_dib(p: &Rgba) -> Vec<u8> {
    let stride = p.w as usize * 4;
    let mut d = Vec::with_capacity(HEADER + p.px.len());
    for v in [HEADER as u32, p.w, p.h, 1 | (32 << 16), 0, p.px.len() as u32, 0, 0, 0, 0] {
        d.extend_from_slice(&v.to_le_bytes());
    }
    for row in p.px.chunks_exact(stride).rev() {
        d.extend(row.chunks_exact(4).flat_map(|c| [c[2], c[1], c[0], c[3]]));
    }
    d
}

/// At most `side` px wide and high: each pixel the mean of those it covers.
pub fn shrink(p: &Rgba, side: u32) -> Rgba {
    let k = (side as f64 / p.w.max(p.h) as f64).min(1.0);
    let (w, h) = (((p.w as f64 * k) as u32).max(1), ((p.h as f64 * k) as u32).max(1));
    if (w, h) == (p.w, p.h) {
        return p.clone();
    }
    let mut px = Vec::with_capacity((w * h * 4) as usize);
    for y in 0..h as u64 {
        let (y0, y1) = (y * p.h as u64 / h as u64, ((y + 1) * p.h as u64 / h as u64).max(y * p.h as u64 / h as u64 + 1));
        for x in 0..w as u64 {
            let (x0, x1) = (x * p.w as u64 / w as u64, ((x + 1) * p.w as u64 / w as u64).max(x * p.w as u64 / w as u64 + 1));
            let (mut s, mut n) = ([0u64; 4], 0);
            for yy in y0..y1 {
                for xx in x0..x1 {
                    let i = ((yy * p.w as u64 + xx) * 4) as usize;
                    (0..4).for_each(|c| s[c] += p.px[i + c] as u64);
                    n += 1;
                }
            }
            px.extend(s.map(|v| (v / n) as u8));
        }
    }
    Rgba { w, h, px }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Rgba {
        Rgba { w: 3, h: 2, px: vec![255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255] }
    }

    #[test]
    fn a_picture_survives_both_forms() {
        let p = sample();
        assert_eq!(from_png(&to_png(&p).unwrap()).unwrap(), p);
        assert_eq!(from_dib(&to_dib(&p)).unwrap(), p);
    }

    #[test]
    fn an_empty_fourth_byte_is_not_see_through() {
        let mut d = to_dib(&sample());
        d[HEADER..].chunks_exact_mut(4).for_each(|c| c[3] = 0);
        assert_eq!(from_dib(&d).unwrap(), sample());
    }

    #[test]
    fn rows_of_24_bits_are_padded_and_may_run_from_the_top() {
        // 1 x 2, blue green red + a byte of padding, height negative: top first.
        let mut d = Vec::new();
        for v in [40u32, 1, (-2i32) as u32, 1 | (24 << 16), 0, 0, 0, 0, 0, 0] {
            d.extend_from_slice(&v.to_le_bytes());
        }
        d.extend_from_slice(&[3, 2, 1, 0, 6, 5, 4, 0]);
        assert_eq!(from_dib(&d).unwrap().px, [1, 2, 3, 255, 4, 5, 6, 255]);
    }

    #[test]
    fn broken_bitmaps_are_refused_without_a_crash() {
        let good = to_dib(&sample());
        for cut in 0..good.len() {
            let _ = from_dib(&good[..cut]);
        }
        let mut huge = good.clone();
        huge[4..8].copy_from_slice(&i32::MAX.to_le_bytes());
        huge[8..12].copy_from_slice(&i32::MIN.to_le_bytes());
        assert!(from_dib(&huge).is_none() && from_dib(&[0xff; 60]).is_none());
        assert!(from_png(&good).is_none());
    }

    #[test]
    fn a_small_one_keeps_its_shape() {
        let s = shrink(&Rgba { w: 1000, h: 500, px: vec![200; 1000 * 500 * 4] }, 100);
        assert_eq!((s.w, s.h, s.px[0]), (100, 50, 200));
        assert!(shrink(&sample(), 100) == sample());
    }

    #[test]
    fn links_are_told_from_text() {
        assert!(is_link("https://example.org/a?b=c") && is_link(" http://example.org\n"));
        assert!(!is_link("see https://example.org") && !is_link("https://") && !is_link("ftp://example.org"));
    }
}
