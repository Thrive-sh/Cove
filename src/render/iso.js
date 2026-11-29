// src/render/iso.js
// Matematika proyeksi isometrik + helper warna.
//
// Aturan koordinat (dipakai SEMUA modul render):
//   - Koordinat dunia  : (tx, ty) = kolom/baris grid, bilangan bulat.
//   - Koordinat layar  : piksel dunia (belum dikali zoom kamera).
//   - Ubin berbentuk belah ketupat (diamond) selebar tileWidth, setinggi tileHeight.
//   - Titik (0, 0) dunia berada di ubin (0, 0); origin kamera menentukan offset layar.
//
// Semua transformasi bolak-balik (tile <-> piksel) dijaga simetris supaya
// pemilihan ubin di bawah kursor sentuh selalu tepat.

/** Proyeksi tile -> piksel (?px dunia?) */
export function tileToScreen(tx, ty, tw, th) {
  return {
    x: (tx - ty) * (tw / 2),
    y: (tx + ty) * (th / 2),
  };
}

/** Proyeksi piksel -> tile (kebalikan persis dari tileToScreen). */
export function screenToTile(px, py, tw, th) {
  return {
    tx: (px / (tw / 2) + py / (th / 2)) / 2,
    ty: (py / (th / 2) - px / (tw / 2)) / 2,
  };
}

/** Pusat (titik tengah belah ketupat) sebuah ubin dalam piksel dunia. */
export function tileCenter(tx, ty, tw, th) {
  const p = tileToScreen(tx, ty, tw, th);
  return { x: p.x, y: p.y + th / 2 };
}

/** Delapan titik belah ketupat satu ubin (atas, kanan, bawah, kiri). */
export function tileCorners(tx, ty, tw, th) {
  const p = tileToScreen(tx, ty, tw, th);
  const hw = tw / 2;
  const hh = th / 2;
  return {
    top: { x: p.x, y: p.y },
    right: { x: p.x + hw, y: p.y + hh },
    bottom: { x: p.x, y: p.y + th },
    left: { x: p.x - hw, y: p.y + hh },
  };
}

/**
 * Bentuk belah ketupat untuk canvas / SVG (bisa di-offset vertikal & diperbesar).
 * Mengembalikan string path "M x y L ... Z" agar bisa dipakai ctx.fill(path)
 * di Canvas maupun <path d="..."> di SVG.
 */
export function diamondPath(tx, ty, tw, th, offsetY = 0, scale = 1) {
  const p = tileToScreen(tx, ty, tw, th);
  const hw = (tw / 2) * scale;
  const hh = (th / 2) * scale;
  const top = p.y + offsetY + (th / 2) * (1 - scale);
  return (
    `M ${round(p.x)} ${round(top)} ` +
    `L ${round(p.x + hw)} ${round(top + hh)} ` +
    `L ${round(p.x)} ${round(top + th * scale)} ` +
    `L ${round(p.x - hw)} ${round(top + hh)} Z`
  );
}

/** Polyline berbentuk belah ketupat pada Path2D (dipakai untuk batch fill). */
export function diamondToPath(target, tx, ty, tw, th, offsetY = 0, scale = 1) {
  const p = tileToScreen(tx, ty, tw, th);
  const hw = (tw / 2) * scale;
  const hh = (th / 2) * scale;
  const top = p.y + offsetY + (th / 2) * (1 - scale);
  target.moveTo(p.x, top);
  target.lineTo(p.x + hw, top + hh);
  target.lineTo(p.x, top + th * scale);
  target.lineTo(p.x - hw, top + hh);
  target.closePath();
  return target;
}

function round(v) {
  return Math.round(v * 100) / 100;
}

// ---------------------------------------------------------------------------
// Warna
// ---------------------------------------------------------------------------

const hexCache = new Map();

/** "#7ea34a" -> {r,g,b}. Hasil di-cache karena dipanggil ribuan kali per frame. */
export function parseHex(hex) {
  let c = hexCache.get(hex);
  if (c) return c;
  let h = hex.replace("#", "");
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  c = { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  hexCache.set(hex, c);
  return c;
}

export function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return "#" + ((1 << 24) | (clamp(r) << 16) | (clamp(g) << 8) | clamp(b)).toString(16).slice(1);
}

/** Campur dua warna hex. t=0 -> a, t=1 -> b. */
export function mixColor(a, b, t) {
  const ca = parseHex(a);
  const cb = parseHex(b);
  return rgbToHex(ca.r + (cb.r - ca.r) * t, ca.g + (cb.g - ca.g) * t, ca.b + (cb.b - ca.b) * t);
}

/** Perterang (+) / pergela (-) warna. amount 0..1 */
export function shadeColor(hex, amount) {
  return amount >= 0 ? mixColor(hex, "#ffffff", amount) : mixColor(hex, "#000000", -amount);
}

/** Deret warna: satu hex dasar + langkah terang/gelap tetap. */
export function buildRamp(hex, steps = 6) {
  const ramp = [];
  for (let i = 0; i < steps; i++) {
    ramp.push(shadeColor(hex, (i / (steps - 1) - 0.5) * 0.22));
  }
  return ramp;
}

// ---------------------------------------------------------------------------
// Deterministik (untuk variasi ubin yang stabil antar frame)
// ---------------------------------------------------------------------------

/** Hash integer 2D -> [0, 1). Stabil untuk koordinat yang sama. */
export function tileNoise(tx, ty, salt = 0) {
  let h = (tx * 73856093) ^ (ty * 19349663) ^ (salt * 83492791);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth (bilinear) value noise — untuk pola besar seperti padang/hutan. */
export function smoothNoise(x, y, salt = 0) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = tileNoise(x0, y0, salt);
  const n10 = tileNoise(x0 + 1, y0, salt);
  const n01 = tileNoise(x0, y0 + 1, salt);
  const n11 = tileNoise(x0 + 1, y0 + 1, salt);
  const a = n00 + (n10 - n00) * sx;
  const b = n01 + (n11 - n01) * sx;
  return a + (b - a) * sy;
}
