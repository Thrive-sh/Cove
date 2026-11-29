// src/render/props.js
// Properti alam (pohon berdaun lebar, pinus/cemara, semak berbunga, batu
// berlumut) dengan siluet organik berlapis dan goyangan angin real-time.
//
// Peningkatan utama:
//   - Pengelompokan hutan/padang organik berbasis smoothNoise + jitter acak
//     lebar agar pohon tidak pernah berbaris seperti pola titik grid.
//   - Posisi dasar (basePoint) diselaraskan persis dengan proyeksi isometrik
//     & tinggi permukaan kontinu TerrainSurface -> akar selalu menapak tanah.
//   - Atlas sprite 2x resolusi dengan 4 variasi bentuk & warna alami (tanpa
//     emoji, tanpa aset eksternal) + goyangan shear di pangkal batang yang
//     mengikuti gelombang angin global (`wind.js`).

import { tileToScreen, tileNoise, smoothNoise, shadeColor } from "./iso.js";
import { TREE_STYLES, ROCK_STYLE } from "./sprites.js";
import { treeSwayAt } from "./wind.js";

/** Deskripsi properti untuk ubin tertentu, atau null (pengelompokan organik). */
export function propAt(tile, tx, ty) {
  const n = tileNoise(tx, ty, 23);
  const grove = smoothNoise(tx * 0.16, ty * 0.16, 41);

  if (tile === "forest") {
    // Rumpang alami di dalam hutan supaya kanopi terlihat seperti rimba asli.
    if (n < 0.16) return null;
    const kind = tileNoise(tx, ty, 31) > 0.52 ? "pine" : "broadleaf";
    const scale = 0.78 + tileNoise(tx, ty, 37) * 0.52;
    return { kind, scale, jitter: n };
  }
  if (tile === "grass") {
    // Padang terbuka: pohon tumbuh berkelompok kecil alami (bukan bintik rata).
    const treeChance = 0.84 - grove * 0.16; // lebih jarang di tengah padang terbuka
    if (n > treeChance) {
      const kind = tileNoise(tx, ty, 33) > 0.64 ? "pine" : "broadleaf";
      return { kind, scale: 0.64 + tileNoise(tx, ty, 41) * 0.42, jitter: n };
    }
    if (n < 0.085 + grove * 0.05) {
      return { kind: "bush", scale: 0.55 + tileNoise(tx, ty, 43) * 0.45, jitter: n };
    }
    return null;
  }
  if (tile === "sand") {
    return n > 0.94 ? { kind: "bush", scale: 0.45, jitter: n } : null;
  }
  if (tile === "mountain") {
    if (n > 0.72) {
      return { kind: "rock", scale: 0.68 + tileNoise(tx, ty, 47) * 0.52, jitter: n };
    }
    if (n < 0.06) {
      return { kind: "pine", scale: 0.62, jitter: n };
    }
    return null;
  }
  return null;
}

/** Hitung posisi grid fraksional organik sebuah properti (memecah baris grid). */
function propCoords(tx, ty) {
  return {
    fx: tx + 0.5 + (tileNoise(tx, ty, 9) - 0.5) * 0.76,
    fy: ty + 0.5 + (tileNoise(tx, ty, 13) - 0.5) * 0.76,
  };
}

/** Kumpulkan properti per kedalaman (x + y) untuk urutan gambar isometrik. */
export function collectPropsByDepth(world, vis, surface = null) {
  const buckets = new Map();
  const wl = world.waterLevel;
  for (let x = vis.x0; x <= vis.x1; x++) {
    for (let y = vis.y0; y <= vis.y1; y++) {
      const tile = world.getTile(x, y);
      if (!tile) continue;
      const prop = propAt(tile, x, y);
      if (!prop) continue;

      const c = propCoords(x, y);
      // Pastikan pohon & batu tidak pernah berdiri di area tergenang air,
      // namun lembah kering jauh dari danau tetap boleh ditumbuhi pohon.
      const groundH = surface
        ? surface.rawHeightAt(c.fx, c.fy)
        : world.heightAt(c.fx, c.fy) - wl;
      const wm = surface ? surface.sampleField(surface.waterMask, c.fx, c.fy) : 1;
      const minDry = prop.kind === "bush" ? 0.55 : 1.45;
      if (wm > 0.14 && groundH <= minDry) continue;

      // Hindari pohon di tepat bibir jurang luar pulau.
      if (c.fx < 0.7 || c.fy < 0.7 || c.fx > world.width - 0.7 || c.fy > world.height - 0.7) {
        continue;
      }

      const depth = x + y;
      let list = buckets.get(depth);
      if (!list) {
        list = [];
        buckets.set(depth, list);
      }
      list.push({ x, y, fx: c.fx, fy: c.fy, groundH, prop });
    }
  }
  return buckets;
}

const WORLD_PROPS_CACHE = new WeakMap();
const CANOPY_CACHE = new WeakMap();

/**
 * Daftar seluruh properti dunia yang sudah diurutkan kedalaman (fx + fy) dan
 * di-cache per versi dunia -> nol alokasi, nol sort, nol noise ulang per frame.
 */
export function getWorldProps(world, surface = null, tileW = 64, tileH = 32) {
  let cached = WORLD_PROPS_CACHE.get(world);
  if (cached && cached.version === world.version && cached.tileW === tileW && cached.tileH === tileH) {
    return cached.items;
  }

  const items = [];
  const reflectors = [];
  const wl = world.waterLevel;
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      const tile = world.getTile(x, y);
      if (!tile) continue;
      const prop = propAt(tile, x, y);
      if (!prop) continue;
      const c = propCoords(x, y);
      const groundH = surface
        ? surface.rawHeightAt(c.fx, c.fy)
        : world.heightAt(c.fx, c.fy) - wl;
      const wm = surface ? surface.sampleField(surface.waterMask, c.fx, c.fy) : 1;
      const minDry = prop.kind === "bush" ? 0.55 : 1.45;
      if (wm > 0.14 && groundH <= minDry) continue;
      if (c.fx < 0.7 || c.fy < 0.7 || c.fx > world.width - 0.7 || c.fy > world.height - 0.7) {
        continue;
      }
      const sp = tileToScreen(c.fx, c.fy, tileW, tileH);
      let reflectsInWater = false;
      if (surface && wm > 0.12 && groundH < 6.5 && (prop.kind === "broadleaf" || prop.kind === "pine")) {
        const fxFront = c.fx + 0.85;
        const fyFront = c.fy + 0.85;
        if (surface.sampleField(surface.waterMask, fxFront, fyFront) > 0.45 &&
            surface.rawHeightAt(fxFront, fyFront) < -0.2) {
          reflectsInWater = true;
        }
      }
      const entry = {
        x,
        y,
        fx: c.fx,
        fy: c.fy,
        groundH,
        cx: sp.x,
        cy: sp.y - groundH,
        variant: tileNoise(x, y, 57),
        reflectsInWater,
        prop,
      };
      items.push(entry);
      if (reflectsInWater) reflectors.push(entry);
    }
  }
  items.sort((a, b) => (a.fx + a.fy) - (b.fx + b.fy));
  WORLD_PROPS_CACHE.set(world, { version: world.version, tileW, tileH, items, reflectors });
  return items;
}

/**
 * Kanvas kanopi hutan jarak jauh (zoom < 0.52) yang dipanggang sekali per
 * versi dunia agar zoom-out tidak pernah membangun ribuan elips tiap frame.
 */
function getCanopyOverview(world, surface, items, tileW, tileH) {
  if (typeof document === "undefined" || typeof document.createElement !== "function" || !world || !surface) {
    return null;
  }
  let cached = CANOPY_CACHE.get(world);
  if (cached && cached.version === world.version && cached.tileW === tileW && cached.tileH === tileH) {
    return cached;
  }

  const b = surface.worldPixelBounds();
  const worldW = b.maxX - b.minX;
  const worldH = b.maxY - b.minY;
  const scale = Math.min(0.18, 1024 / Math.max(1, worldW));
  const cw = Math.max(2, Math.ceil(worldW * scale));
  const ch = Math.max(2, Math.ceil(worldH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const g = canvas.getContext("2d");
  if (!g) return null;

  g.save();
  g.scale(scale, scale);
  g.translate(-b.minX, -b.minY);

  g.fillStyle = "rgba(34, 62, 28, 0.88)";
  g.beginPath();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.prop.kind !== "pine") continue;
    const r = 8.5 * it.prop.scale;
    const cy = it.cy - r * 0.75;
    g.moveTo(it.cx + r * 0.85, cy);
    g.ellipse(it.cx, cy, r * 0.85, r * 0.92, 0, 0, Math.PI * 2);
  }
  g.fill();

  g.fillStyle = "rgba(56, 90, 38, 0.85)";
  g.beginPath();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.prop.kind === "pine") continue;
    const r = (it.prop.kind === "bush" || it.prop.kind === "rock" ? 4.2 : 8.5) * it.prop.scale;
    const cy = it.cy - r * 0.75;
    g.moveTo(it.cx + r, cy);
    g.ellipse(it.cx, cy, r, r * 0.82, 0, 0, Math.PI * 2);
  }
  g.fill();

  g.fillStyle = "rgba(116, 152, 68, 0.46)";
  g.beginPath();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.prop.kind !== "broadleaf") continue;
    const r = 8.5 * it.prop.scale;
    const cy = it.cy - r * 0.75;
    g.moveTo(it.cx - r * 0.25 + r * 0.52, cy - r * 0.25);
    g.ellipse(it.cx - r * 0.25, cy - r * 0.25, r * 0.52, r * 0.42, 0, 0, Math.PI * 2);
  }
  g.fill();
  g.restore();

  cached = {
    version: world.version,
    tileW,
    tileH,
    canvas,
    worldX: b.minX,
    worldY: b.minY,
    worldW: cw / scale,
    worldH: ch / scale,
    scale,
    cw,
    ch,
  };
  CANOPY_CACHE.set(world, cached);
  return cached;
}

/** Gambar kanopi hutan jarak jauh (cropped 1 drawImage) saat zoom < 0.52. */
export function drawCanopyOverview(ctx, world, surface, viewBounds, tileW, tileH) {
  const all = getWorldProps(world, surface, tileW, tileH);
  const ov = getCanopyOverview(world, surface, all, tileW, tileH);
  if (!ov) return false;
  const x0 = Math.max(ov.worldX, viewBounds.minX);
  const y0 = Math.max(ov.worldY, viewBounds.minY);
  const x1 = Math.min(ov.worldX + ov.worldW, viewBounds.maxX);
  const y1 = Math.min(ov.worldY + ov.worldH, viewBounds.maxY);
  if (x1 <= x0 || y1 <= y0) return true;

  const sc = ov.scale;
  const sx = Math.max(0, (x0 - ov.worldX) * sc - 1);
  const sy = Math.max(0, (y0 - ov.worldY) * sc - 1);
  const sx1 = Math.min(ov.cw, (x1 - ov.worldX) * sc + 1);
  const sy1 = Math.min(ov.ch, (y1 - ov.worldY) * sc + 1);
  const sw = sx1 - sx;
  const sh = sy1 - sy;
  if (sw <= 0.5 || sh <= 0.5) return true;

  ctx.drawImage(ov.canvas, sx, sy, sw, sh, ov.worldX + sx / sc, ov.worldY + sy / sc, sw / sc, sh / sc);
  return true;
}

/** Gambar bayangan + properti bergoyang satu kelompok kedalaman. */
export function drawPropsForDepth(ctx, list, surfaceOffset, tileW, tileH, zoom, world = null, opts = null) {
  if (!list.length) return;
  const time = opts && opts.time ? opts.time : 0;
  const surface = opts && opts.surface ? opts.surface : null;
  const shadowAlpha = opts && opts.shadowAlpha !== undefined ? opts.shadowAlpha : 1;

  if (!opts || !opts.preSorted) {
    list.sort((a, b) => (a.fx + a.fy) - (b.fx + b.fy));
  }

  if (zoom < 0.52) {
    ctx.fillStyle = "rgba(34, 62, 28, 0.88)";
    ctx.beginPath();
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item.prop.kind !== "pine") continue;
      const pos = basePoint(item, surfaceOffset, tileW, tileH, world, surface);
      const r = 8.5 * item.prop.scale;
      const cy = pos.cy - r * 0.75;
      ctx.moveTo(pos.cx + r * 0.85, cy);
      ctx.ellipse(pos.cx, cy, r * 0.85, r * 0.92, 0, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.fillStyle = "rgba(56, 90, 38, 0.85)";
    ctx.beginPath();
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item.prop.kind === "pine") continue;
      const pos = basePoint(item, surfaceOffset, tileW, tileH, world, surface);
      const r = (item.prop.kind === "bush" || item.prop.kind === "rock" ? 4.2 : 8.5) * item.prop.scale;
      const cy = pos.cy - r * 0.75;
      ctx.moveTo(pos.cx + r, cy);
      ctx.ellipse(pos.cx, cy, r, r * 0.82, 0, 0, Math.PI * 2);
    }
    ctx.fill();
    return;
  }

  const count = list.length;
  const positions = new Array(count);
  const sways = new Array(count);
  const doSway = zoom >= 0.70 && (!opts || opts.allowSway !== false);

  for (let i = 0; i < count; i++) {
    const item = list[i];
    const pos = basePoint(item, surfaceOffset, tileW, tileH, world, surface);
    positions[i] = pos;
    if (doSway) {
      const kind = item.prop.kind;
      const flex = kind === "rock" ? 0 : kind === "bush" ? 1.25 : kind === "pine" ? 0.78 : 1.05;
      sways[i] = flex > 0 ? treeSwayAt(pos.fx, pos.fy, time, flex) : 0;
    } else {
      sways[i] = 0;
    }
  }

  // Bayangan jatuh & kontak AO tanpa alokasi Path2D
  if (shadowAlpha > 0.02) {
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const item = list[i];
      const pos = positions[i];
      const kind = item.prop.kind;
      const scale = item.prop.scale;
      const r = tileW * (kind === "bush" ? 0.105 : kind === "rock" ? 0.115 : 0.155) * scale;
      const offX = tileW * (kind === "pine" ? 0.16 : 0.13) * scale + sways[i] * 16;
      const offY = tileW * 0.068 * scale;
      const stretch = kind === "pine" ? 1.55 : kind === "bush" ? 1.15 : 1.32;
      ctx.moveTo(pos.cx + offX + r * stretch, pos.cy + offY);
      ctx.ellipse(pos.cx + offX, pos.cy + offY, r * stretch, r * 0.44, 0.22, 0, Math.PI * 2);
    }
    ctx.fillStyle = `rgba(18, 34, 22, ${(0.14 * shadowAlpha).toFixed(3)})`;
    ctx.fill();

    if (zoom >= 0.85) {
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const item = list[i];
        const pos = positions[i];
        const kind = item.prop.kind;
        const cr = tileW * (kind === "bush" ? 0.08 : 0.095) * item.prop.scale;
        ctx.moveTo(pos.cx + cr, pos.cy + 0.5);
        ctx.ellipse(pos.cx, pos.cy + 0.5, cr, cr * 0.48, 0, 0, Math.PI * 2);
      }
      ctx.fillStyle = `rgba(16, 28, 16, ${(0.19 * shadowAlpha).toFixed(3)})`;
      ctx.fill();
    }
  }

  // Gambar sprite dengan direct setTransform (tanpa save/restore tiap pohon!)
  const hasMatrix = doSway && typeof ctx.getTransform === "function" && typeof ctx.setTransform === "function";
  const baseMat = hasMatrix ? ctx.getTransform() : null;
  let dirtyMat = false;

  for (let i = 0; i < count; i++) {
    const item = list[i];
    const pos = positions[i];
    const sway = sways[i];
    const variant = item.variant !== undefined ? item.variant : tileNoise(item.x, item.y, 57);
    const sprite = getSprite(item.prop, tileW, variant);

    if (sprite) {
      if (baseMat && Math.abs(sway) > 0.002) {
        ctx.setTransform(
          baseMat.a, 0,
          -baseMat.a * sway, baseMat.d,
          baseMat.e + baseMat.a * pos.cx,
          baseMat.f + baseMat.d * pos.cy,
        );
        ctx.drawImage(sprite.canvas, -sprite.ax, -sprite.ay, sprite.w, sprite.h);
        dirtyMat = true;
      } else {
        if (dirtyMat) {
          ctx.setTransform(baseMat.a, baseMat.b, baseMat.c, baseMat.d, baseMat.e, baseMat.f);
          dirtyMat = false;
        }
        ctx.drawImage(sprite.canvas, pos.cx - sprite.ax, pos.cy - sprite.ay, sprite.w, sprite.h);
      }
    } else {
      if (dirtyMat) {
        ctx.setTransform(baseMat.a, baseMat.b, baseMat.c, baseMat.d, baseMat.e, baseMat.f);
        dirtyMat = false;
      }
      drawProp(ctx, item.prop, pos.cx, pos.cy, tileW, variant);
    }
  }

  if (dirtyMat && baseMat) {
    ctx.setTransform(baseMat.a, baseMat.b, baseMat.c, baseMat.d, baseMat.e, baseMat.f);
  }
}

/**
 * Gambar pantulan samar & beriak dari pepohonan di tepi utara danau di atas
 * permukaan air sebelum animasi kilau air digambar.
 */
export function drawShoreReflections(ctx, world, surface, viewBounds, tileW, tileH, zoom, time) {
  if (zoom < 0.72 || !surface || !world) return;
  getWorldProps(world, surface, tileW, tileH);
  const cached = WORLD_PROPS_CACHE.get(world);
  const reflectors = cached && cached.reflectors;
  if (!reflectors || !reflectors.length) return;

  const minX = viewBounds.minX - 64;
  const maxX = viewBounds.maxX + 64;
  const minY = viewBounds.minY - 96;
  const maxY = viewBounds.maxY + 64;
  const fade = Math.min(1, (zoom - 0.72) / 0.35);

  const prevAlpha = ctx.globalAlpha;
  ctx.globalAlpha = 0.16 * fade;
  const hasMatrix = typeof ctx.getTransform === "function" && typeof ctx.setTransform === "function";
  const baseMat = hasMatrix ? ctx.getTransform() : null;

  for (let i = 0; i < reflectors.length; i++) {
    const item = reflectors[i];
    if (item.cx < minX || item.cx > maxX || item.cy < minY || item.cy > maxY) continue;
    const sprite = getSprite(item.prop, tileW, item.variant);
    if (!sprite) continue;

    const rippleX = Math.sin(time * 2.1 + item.fx * 1.7 + item.fy) * 1.8;
    const waterY = item.cy + item.groundH + 4;
    if (baseMat) {
      ctx.setTransform(
        baseMat.a, 0,
        0, -baseMat.d * 0.58,
        baseMat.e + baseMat.a * (item.cx + rippleX),
        baseMat.f + baseMat.d * waterY,
      );
      ctx.drawImage(sprite.canvas, -sprite.ax, -sprite.ay, sprite.w, sprite.h);
    }
  }
  if (baseMat) {
    ctx.setTransform(baseMat.a, baseMat.b, baseMat.c, baseMat.d, baseMat.e, baseMat.f);
  }
  ctx.globalAlpha = prevAlpha;
}

// ---------------------------------------------------------------------------
// Atlas sprite properti resolusi 1.5x (4 skala x 4 variasi organik — tajam & hemat RAM)
// ---------------------------------------------------------------------------

const SPRITE_CACHE = new Map();
const SCALE_BUCKETS = [0.62, 0.82, 1.04, 1.24];
const VARIANT_BUCKETS = 4;
const SPRITE_TYPES = ["broadleaf", "pine", "bush", "rock"];

function bucketOf(value, buckets) {
  let best = 0;
  let diff = Infinity;
  for (let i = 0; i < buckets.length; i++) {
    const d = Math.abs(buckets[i] - value);
    if (d < diff) {
      diff = d;
      best = i;
    }
  }
  return best;
}

function getSprite(prop, tileW, variant) {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  const type = SPRITE_TYPES.includes(prop.kind) ? prop.kind : "broadleaf";
  if (tileW !== 64) return null;
  const scaleIdx = bucketOf(prop.scale, SCALE_BUCKETS);
  const varIdx = Math.min(VARIANT_BUCKETS - 1, Math.floor(variant * VARIANT_BUCKETS));
  const key = type + ":" + scaleIdx + ":" + varIdx;
  let sprite = SPRITE_CACHE.get(key);
  if (!sprite) {
    sprite = buildSprite(type, SCALE_BUCKETS[scaleIdx], (varIdx + 0.5) / VARIANT_BUCKETS, varIdx);
    SPRITE_CACHE.set(key, sprite);
  }
  return sprite;
}

function buildSprite(kind, scale, variant, varIdx) {
  const RES = 1.5;
  let w;
  let h;
  let pad;
  if (kind === "rock") {
    w = Math.ceil(30 * scale) + 6;
    h = Math.ceil(16 * scale) + 6;
    pad = 4;
  } else if (kind === "bush") {
    w = Math.ceil(26 * scale) + 6;
    h = Math.ceil(16 * scale) + 6;
    pad = 4;
  } else if (kind === "pine") {
    w = Math.ceil(46 * scale) + 8;
    h = Math.ceil(54 * scale) + 8;
    pad = 5;
  } else {
    w = Math.ceil(54 * scale) + 8;
    h = Math.ceil(50 * scale) + 8;
    pad = 5;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * RES);
  canvas.height = Math.round(h * RES);
  const ctx = canvas.getContext("2d");
  ctx.scale(RES, RES);
  const baseX = w / 2;
  const baseY = h - pad;
  if (kind === "rock") drawRock(ctx, baseX, baseY, scale, varIdx);
  else if (kind === "bush") drawBush(ctx, baseX, baseY, scale, variant, varIdx);
  else drawTree(ctx, baseX, baseY, scale, kind, variant, varIdx);
  return { canvas, ax: baseX, ay: baseY, w, h };
}

/** Buang cache atlas (dipakai saat dev/tes). */
export function clearSpriteCache() {
  SPRITE_CACHE.clear();
}

/**
 * Titik dasar properti di piksel dunia: selaras eksak dengan tileToScreen(fx, fy)
 * dan tinggi permukaan kontinu TerrainSurface.
 */
function basePoint(item, surfaceOffset, tileW, tileH, world, surface) {
  if (item.cx !== undefined && item.cy !== undefined) {
    return { cx: item.cx, cy: item.cy, fx: item.fx, fy: item.fy, ground: item.groundH };
  }
  const fx = item.fx !== undefined ? item.fx : item.x + 0.5;
  const fy = item.fy !== undefined ? item.fy : item.y + 0.5;
  const p = tileToScreen(fx, fy, tileW, tileH);
  let ground;
  if (item.groundH !== undefined) {
    ground = item.groundH;
  } else if (surface) {
    ground = surface.surfaceHeightAt(fx, fy);
  } else if (world && typeof world.heightAt === "function" && world.waterLevel !== undefined) {
    ground = world.heightAt(fx, fy) - world.waterLevel;
  } else {
    ground = -surfaceOffset(item.x, item.y);
  }
  return { cx: p.x, cy: p.y - ground, fx, fy, ground };
}

export function drawProp(ctx, prop, cx, cy, tileW, variant = 0) {
  const s = tileW / 64;
  const varIdx = Math.min(VARIANT_BUCKETS - 1, Math.floor(variant * VARIANT_BUCKETS));
  if (prop.kind === "rock") return drawRock(ctx, cx, cy, prop.scale * s, varIdx);
  if (prop.kind === "bush") return drawBush(ctx, cx, cy, prop.scale * s, variant, varIdx);
  return drawTree(ctx, cx, cy, prop.scale * s, prop.kind, variant, varIdx);
}

/** Helper deterministik ringan untuk variasi organik di dalam kanvas sprite. */
function sprRand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// ---------------------------------------------------------------------------
// Penggambar pohon, semak, & batu bergaya lukisan alam berlapis
// ---------------------------------------------------------------------------

function drawTree(ctx, cx, cy, s, kind, variant, varIdx = 0) {
  const style = TREE_STYLES[kind] || TREE_STYLES.broadleaf;
  const palette = (style.variants && style.variants[varIdx % style.variants.length]) || style.leaves;
  const isPine = kind === "pine";
  const h = (isPine ? 46 : 36) * s;
  const trunkW = (isPine ? 2.4 : 3.2) * s;
  const lean = (variant - 0.5) * 3.2 * s;

  // Rumput pangkal & akar mencengkeram tanah (menghilangkan kesan "ditempel")
  ctx.fillStyle = "rgba(38, 62, 24, 0.32)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 0.6 * s, trunkW * 1.9, trunkW * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = style.trunkDark || shadeColor(style.trunk, -0.18);
  ctx.lineWidth = 1.25 * s;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - trunkW * 0.55, cy - 0.5 * s);
  ctx.quadraticCurveTo(cx - trunkW * 1.35, cy + 0.6 * s, cx - trunkW * 2.1, cy + 1.4 * s);
  ctx.moveTo(cx + trunkW * 0.55, cy - 0.4 * s);
  ctx.quadraticCurveTo(cx + trunkW * 1.25, cy + 0.7 * s, cx + trunkW * 1.9, cy + 1.3 * s);
  ctx.stroke();

  // Batang bertekstur kulit kayu dengan sisi terang (kiri) & teduh (kanan)
  const trunkTop = cy - (isPine ? h * 0.88 : h * 0.58);
  ctx.beginPath();
  ctx.moveTo(cx - trunkW * 0.68, cy + 0.4 * s);
  ctx.quadraticCurveTo(cx - trunkW * 0.42 + lean * 0.25, (cy + trunkTop) * 0.5, cx - trunkW * 0.30 + lean * 0.55, trunkTop);
  ctx.lineTo(cx + trunkW * 0.30 + lean * 0.55, trunkTop);
  ctx.quadraticCurveTo(cx + trunkW * 0.44 + lean * 0.25, (cy + trunkTop) * 0.5, cx + trunkW * 0.68, cy + 0.4 * s);
  ctx.closePath();
  ctx.fillStyle = style.trunk;
  ctx.fill();

  // Sisi terang batang terkena matahari kiri-atas
  ctx.beginPath();
  ctx.moveTo(cx - trunkW * 0.62, cy + 0.3 * s);
  ctx.lineTo(cx - trunkW * 0.08, cy + 0.2 * s);
  ctx.lineTo(cx - trunkW * 0.05 + lean * 0.55, trunkTop);
  ctx.lineTo(cx - trunkW * 0.30 + lean * 0.55, trunkTop);
  ctx.closePath();
  ctx.fillStyle = style.trunkLight || shadeColor(style.trunk, 0.18);
  ctx.fill();

  // Sisi bayangan kanan batang
  ctx.beginPath();
  ctx.moveTo(cx + trunkW * 0.12, cy + 0.3 * s);
  ctx.lineTo(cx + trunkW * 0.66, cy + 0.3 * s);
  ctx.lineTo(cx + trunkW * 0.30 + lean * 0.55, trunkTop);
  ctx.lineTo(cx + trunkW * 0.08 + lean * 0.55, trunkTop);
  ctx.closePath();
  ctx.fillStyle = style.trunkDark || shadeColor(style.trunk, -0.2);
  ctx.fill();

  if (isPine) {
    // --- Cemara / Pinus organik: 6 lapis dahan jarum melengkung alami ---
    const tiers = 6;
    for (let t = 0; t < tiers; t++) {
      const frac = t / (tiers - 1); // 0 bawah -> 1 puncak
      const yBase = cy - h * (0.20 + frac * 0.66);
      const bx = cx + lean * (0.22 + frac * 0.68);
      const span = (15.5 - frac * 11.2) * s;
      const tierH = (11.5 - frac * 4.5) * s;

      // 1) Dahan bayangan bawah (memberi kedalaman volume 3D)
      const boughs = 5 + (tiers - t);
      ctx.fillStyle = palette[0];
      for (let b = 0; b < boughs; b++) {
        const u = (b / Math.max(1, boughs - 1)) * 2 - 1; // -1..1
        const jitter = (sprRand(varIdx * 31 + t * 13 + b * 7) - 0.5) * 1.8 * s;
        const px = bx + u * span * 0.88 + jitter;
        const droop = Math.abs(u) * 2.8 * s;
        const py = yBase + droop + 1.4 * s;
        const rx = (3.4 + (1 - frac) * 2.2) * s;
        const ry = (2.4 + (1 - frac) * 1.4) * s;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, u * 0.38, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2) Rumpun jarum lapisan tengah
      const midCol = palette[Math.min(2, 1 + Math.floor(frac * 1.8))];
      ctx.fillStyle = midCol;
      for (let b = 0; b < boughs; b++) {
        const u = (b / Math.max(1, boughs - 1)) * 2 - 1;
        const jitter = (sprRand(varIdx * 47 + t * 17 + b * 11) - 0.5) * 1.6 * s;
        const px = bx + u * span * 0.78 + jitter;
        const droop = Math.abs(u) * 2.2 * s;
        const py = yBase - tierH * 0.22 + droop;
        const rx = (3.2 + (1 - frac) * 1.9) * s;
        const ry = (2.5 + (1 - frac) * 1.3) * s;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, u * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3) Sisi kiri-atas terkena sinar matahari
      ctx.fillStyle = palette[Math.min(palette.length - 1, 3 + (frac > 0.55 ? 1 : 0))];
      const litCount = Math.max(2, Math.ceil(boughs * 0.55));
      for (let b = 0; b < litCount; b++) {
        const u = -0.85 + (b / Math.max(1, litCount - 1)) * 0.95;
        const jitter = (sprRand(varIdx * 59 + t * 19 + b * 5) - 0.5) * 1.3 * s;
        const px = bx + u * span * 0.72 + jitter;
        const py = yBase - tierH * 0.38 + Math.abs(u) * 1.6 * s;
        const rx = (2.4 + (1 - frac) * 1.5) * s;
        const ry = (1.8 + (1 - frac) * 1.0) * s;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, u * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Pucuk cemara lembut terkena sinar
    const tipX = cx + lean * 1.05;
    const tipY = cy - h * 0.96;
    ctx.fillStyle = palette[palette.length - 2];
    ctx.beginPath();
    ctx.ellipse(tipX, tipY, 2.2 * s, 4.4 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette[palette.length - 1];
    ctx.beginPath();
    ctx.ellipse(tipX - 0.7 * s, tipY - 0.9 * s, 1.3 * s, 2.5 * s, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineCap = "butt";
    return;
  }

  // --- Pohon berdaun lebar: cabang + kanopi rimbun berlapis organik ---
  ctx.strokeStyle = style.trunkDark || style.trunk;
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(cx + lean * 0.35, cy - h * 0.48);
  ctx.quadraticCurveTo(cx + lean - 5 * s, cy - h * 0.62, cx + lean - 8.5 * s, cy - h * 0.73);
  ctx.moveTo(cx + lean * 0.45, cy - h * 0.52);
  ctx.quadraticCurveTo(cx + lean + 4.5 * s, cy - h * 0.64, cx + lean + 8.0 * s, cy - h * 0.76);
  ctx.stroke();
  ctx.lineCap = "butt";

  // Pusat mahkota sedikit asimetris mengikuti variasi pohon
  const crownX = cx + lean * 0.85;
  const crownY = cy - h * 0.74;
  const rxBase = (13.8 + (varIdx % 2) * 1.8) * s;
  const ryBase = (11.2 + ((varIdx + 1) % 2) * 1.5) * s;

  // Bangun ~28 gumpalan dedaunan dari belakang/bawah (gelap) ke depan/kiri-atas (cerah)
  const layers = [
    { col: palette[0], count: 8, ox: 1.6 * s, oy: 3.6 * s, spread: 0.92, rMin: 4.0, rMax: 6.4 },
    { col: palette[1], count: 9, ox: 0.4 * s, oy: 1.4 * s, spread: 0.88, rMin: 3.8, rMax: 6.0 },
    { col: palette[2], count: 9, ox: -1.2 * s, oy: -0.8 * s, spread: 0.80, rMin: 3.5, rMax: 5.5 },
    { col: palette[3], count: 8, ox: -2.8 * s, oy: -3.0 * s, spread: 0.66, rMin: 2.7, rMax: 4.5 },
    { col: palette[4], count: 6, ox: -4.2 * s, oy: -4.4 * s, spread: 0.46, rMin: 1.7, rMax: 3.1 },
  ];

  for (let l = 0; l < layers.length; l++) {
    const lay = layers[l];
    ctx.fillStyle = lay.col;
    for (let k = 0; k < lay.count; k++) {
      const seed = varIdx * 101 + l * 37 + k * 13;
      const ang = (k / lay.count) * Math.PI * 2 + sprRand(seed) * 0.9;
      const dist = (0.35 + sprRand(seed + 3) * 0.65) * lay.spread;
      const px = crownX + lay.ox + Math.cos(ang) * rxBase * dist;
      const py = crownY + lay.oy + Math.sin(ang) * ryBase * dist;
      const rr = (lay.rMin + sprRand(seed + 7) * (lay.rMax - lay.rMin)) * s;
      const tilt = (sprRand(seed + 11) - 0.5) * 0.7;
      ctx.beginPath();
      ctx.ellipse(px, py, rr, rr * 0.84, tilt, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bintik daun halus di tepi mahkota yang tertimpa sinar matahari
  ctx.fillStyle = palette[4];
  ctx.globalAlpha = 0.62;
  for (let k = 0; k < 7; k++) {
    const seed = varIdx * 71 + k * 19;
    const ang = -Math.PI * 0.95 + (k / 6) * Math.PI * 0.85;
    const dist = 0.65 + sprRand(seed) * 0.35;
    const px = crownX - 2.2 * s + Math.cos(ang) * rxBase * dist;
    const py = crownY - 2.2 * s + Math.sin(ang) * ryBase * dist;
    ctx.beginPath();
    ctx.ellipse(px, py, 1.5 * s, 1.0 * s, ang, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawBush(ctx, cx, cy, s, variant, varIdx = 0) {
  const style = TREE_STYLES.bush;
  const r = 6.8 * s;

  // Rumpun daun bawah (gelap)
  ctx.fillStyle = style.leaves[0];
  for (let i = -2; i <= 2; i++) {
    const px = cx + i * r * 0.42 + (sprRand(varIdx * 17 + i) - 0.5) * 1.5 * s;
    const py = cy - r * (0.32 + (2 - Math.abs(i)) * 0.12);
    ctx.beginPath();
    ctx.ellipse(px, py, r * 0.56, r * 0.44, i * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rumpun tengah
  ctx.fillStyle = style.leaves[1];
  for (let i = -1; i <= 1; i++) {
    const px = cx + i * r * 0.44 - 0.4 * s;
    const py = cy - r * (0.68 - Math.abs(i) * 0.16);
    ctx.beginPath();
    ctx.ellipse(px, py, r * 0.58, r * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Puncak daun terang terkena matahari
  ctx.fillStyle = style.leaves[2];
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.22 + (variant - 0.5) * r * 0.3, cy - r * 0.92, r * 0.54, r * 0.42, -0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = style.leaves[3];
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.36, cy - r * 1.06, r * 0.30, r * 0.22, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Sesekali kuntum bunga liar mungil pada semak
  if (varIdx % 2 === 1 && style.flowers) {
    ctx.fillStyle = style.flowers[varIdx % style.flowers.length];
    for (let f = 0; f < 4; f++) {
      const seed = varIdx * 23 + f * 9;
      const fx = cx + (sprRand(seed) - 0.55) * r * 1.25;
      const fy = cy - r * (0.45 + sprRand(seed + 2) * 0.65);
      ctx.beginPath();
      ctx.arc(fx, fy, 1.05 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRock(ctx, cx, cy, s, varIdx = 0) {
  const w = (8.8 + (varIdx % 2) * 1.4) * s;
  const h = (6.8 + ((varIdx + 1) % 2) * 1.1) * s;
  const flip = varIdx >= 2 ? -1 : 1;

  // Badan batu organik berfaset
  ctx.beginPath();
  ctx.moveTo(cx - w, cy + 0.4 * s);
  ctx.lineTo(cx - w * 0.72, cy - h * 0.78);
  ctx.lineTo(cx - w * 0.14 * flip, cy - h * 1.22);
  ctx.lineTo(cx + w * 0.52, cy - h * 0.80);
  ctx.lineTo(cx + w * 0.96, cy - h * 0.22);
  ctx.lineTo(cx + w * 0.76, cy + 0.4 * s);
  ctx.closePath();
  ctx.fillStyle = ROCK_STYLE.base;
  ctx.fill();

  // Bidang terang menghadap matahari kiri-atas
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.72, cy - h * 0.78);
  ctx.lineTo(cx - w * 0.14 * flip, cy - h * 1.22);
  ctx.lineTo(cx + w * 0.16, cy - h * 0.58);
  ctx.lineTo(cx - w * 0.48, cy - h * 0.34);
  ctx.closePath();
  ctx.fillStyle = ROCK_STYLE.light;
  ctx.fill();

  // Puncak kilau batu
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.54, cy - h * 0.82);
  ctx.lineTo(cx - w * 0.14 * flip, cy - h * 1.22);
  ctx.lineTo(cx + w * 0.04, cy - h * 0.86);
  ctx.closePath();
  ctx.fillStyle = ROCK_STYLE.highlight;
  ctx.fill();

  // Bidang teduh kanan-bawah
  ctx.beginPath();
  ctx.moveTo(cx + w * 0.16, cy - h * 0.58);
  ctx.lineTo(cx + w * 0.52, cy - h * 0.80);
  ctx.lineTo(cx + w * 0.96, cy - h * 0.22);
  ctx.lineTo(cx + w * 0.76, cy + 0.4 * s);
  ctx.lineTo(cx + w * 0.08, cy + 0.4 * s);
  ctx.closePath();
  ctx.fillStyle = ROCK_STYLE.dark;
  ctx.fill();

  // Retakan alami
  ctx.strokeStyle = ROCK_STYLE.crevice;
  ctx.lineWidth = 0.75 * s;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.26, cy - h * 0.88);
  ctx.lineTo(cx + w * 0.02, cy - h * 0.50);
  ctx.lineTo(cx + w * 0.28, cy - h * 0.36);
  ctx.stroke();

  // Lumut lembut menempel di sisi lembap & dasar batu
  ctx.fillStyle = ROCK_STYLE.moss;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.32, cy - 0.5 * s, w * 0.38, 1.8 * s, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ROCK_STYLE.mossLight;
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.38, cy - h * 0.62, w * 0.22, 1.3 * s, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Kerikil pendamping di tanah
  ctx.fillStyle = ROCK_STYLE.dark;
  ctx.beginPath();
  ctx.ellipse(cx + w * 0.88, cy - 0.2 * s, 1.9 * s, 1.1 * s, 0.1, 0, Math.PI * 2);
  ctx.fill();
}
