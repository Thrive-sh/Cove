// src/render/terrain-surface.js
// Pemodelan permukaan medan kontinu & rasterizer per-piksel tanpa garis kotak,
// dioptimasi tinggi agar tetap mulus 60fps di HP RAM 4GB saat digeser & di-zoom.
//
// Optimasi utama:
//   - Tabel noise periodik 256x256 (FBM_LUT & GRAIN_LUT) di-inline di loop piksel
//   - Penulisan piksel langsung 32-bit (Uint32Array) tanpa overhead 4 byte terpisah
//   - Data bioma & pencahayaan dikemas ke Float32Array padat (1x lookup per piksel)
//   - Koordinat layar titik pantai, sampel air, dan alang-alang dipra-hitung sekali
//     per versi dunia sehingga animasi per-frame hampir nol komputasi.

import { tileToScreen } from "./iso.js";

// ---------------------------------------------------------------------------
// Deteksi endianness untuk penulisan cepat Uint32Array ke ImageData RGBA
// ---------------------------------------------------------------------------

const IS_LITTLE_ENDIAN = (() => {
  const buf = new ArrayBuffer(4);
  new Uint32Array(buf)[0] = 0x0a0b0c0d;
  return new Uint8Array(buf)[0] === 0x0d;
})();

// ---------------------------------------------------------------------------
// Tabel noise periodik 256x256 (dibangun sekali saat modul dimuat)
// ---------------------------------------------------------------------------

const N_SIZE = 256;
const N_MASK = N_SIZE - 1;
const NOISE_LUT = new Float32Array(N_SIZE * N_SIZE);
const FBM_LUT = new Float32Array(N_SIZE * N_SIZE);
const GRAIN_LUT = new Float32Array(N_SIZE * N_SIZE);

function hash2d(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 1442695040) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function samplePeriodic(lut, x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = xi & N_MASK;
  const x1 = (x0 + 1) & N_MASK;
  const y0 = (yi & N_MASK) << 8;
  const y1 = ((yi + 1) & N_MASK) << 8;
  const a = lut[y0 | x0] + (lut[y0 | x1] - lut[y0 | x0]) * sx;
  const b = lut[y1 | x0] + (lut[y1 | x1] - lut[y1 | x0]) * sx;
  return a + (b - a) * sy;
}

(function initNoiseTables() {
  for (let y = 0; y < N_SIZE; y++) {
    const row = y << 8;
    for (let x = 0; x < N_SIZE; x++) {
      NOISE_LUT[row | x] = hash2d(x, y, 1);
      const g1 = hash2d(x, y, 19);
      const g2 = hash2d(x >> 1, y >> 1, 37);
      GRAIN_LUT[row | x] = g1 * 0.65 + g2 * 0.35;
    }
  }
  for (let y = 0; y < N_SIZE; y++) {
    const row = y << 8;
    for (let x = 0; x < N_SIZE; x++) {
      const a = samplePeriodic(NOISE_LUT, x * 0.125, y * 0.125);
      const b = samplePeriodic(NOISE_LUT, x * 0.25 + 37.3, y * 0.25 + 11.7);
      const c = samplePeriodic(NOISE_LUT, x * 0.5 + 91.1, y * 0.5 + 63.9);
      FBM_LUT[row | x] = a * 0.56 + b * 0.29 + c * 0.15;
    }
  }
})();

/** Noise halus 2D cepat berbasis tabel (rentang 0..1). */
export function fastNoise2(x, y) {
  return samplePeriodic(NOISE_LUT, x, y);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Arah matahari ternormalisasi dalam ruang grid (tx, ty, tinggi): kiri-atas layar. */
const SUN_RAW = { x: -0.86, y: -0.30, z: 0.48 };
const SUN_LEN = Math.hypot(SUN_RAW.x, SUN_RAW.y, SUN_RAW.z);
export const SUN_DIR = Object.freeze({
  x: SUN_RAW.x / SUN_LEN,
  y: SUN_RAW.y / SUN_LEN,
  z: SUN_RAW.z / SUN_LEN,
});

// ---------------------------------------------------------------------------
// Blur Gaussian 5-tap separable pada grid (w+1) x (h+1)
// ---------------------------------------------------------------------------

function blurField(src, w, h, passes = 2) {
  const sw = w + 1;
  const sh = h + 1;
  let cur = new Float32Array(src);
  let tmp = new Float32Array(sw * sh);

  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < sh; j++) {
      const row = j * sw;
      for (let i = 0; i < sw; i++) {
        const i0 = i > 1 ? i - 2 : 0;
        const i1 = i > 0 ? i - 1 : 0;
        const i3 = i + 1 < sw ? i + 1 : sw - 1;
        const i4 = i + 2 < sw ? i + 2 : sw - 1;
        tmp[row + i] =
          (cur[row + i0] +
            cur[row + i1] * 4 +
            cur[row + i] * 6 +
            cur[row + i3] * 4 +
            cur[row + i4]) *
          0.0625;
      }
    }
    for (let j = 0; j < sh; j++) {
      const j0 = (j > 1 ? j - 2 : 0) * sw;
      const j1 = (j > 0 ? j - 1 : 0) * sw;
      const j2 = j * sw;
      const j3 = (j + 1 < sh ? j + 1 : sh - 1) * sw;
      const j4 = (j + 2 < sh ? j + 2 : sh - 1) * sw;
      for (let i = 0; i < sw; i++) {
        cur[j2 + i] =
          (tmp[j0 + i] +
            tmp[j1 + i] * 4 +
            tmp[j2 + i] * 6 +
            tmp[j3 + i] * 4 +
            tmp[j4 + i]) *
          0.0625;
      }
    }
  }
  return cur;
}

// ---------------------------------------------------------------------------
// TerrainSurface: medan kontinu untuk satu versi dunia
// ---------------------------------------------------------------------------

const SURFACE_CACHE = new WeakMap();

export class TerrainSurface {
  constructor(world, tileW = 64, tileH = 32, slabDepth = 30) {
    this.world = world;
    this.version = world.version;
    this.w = world.width;
    this.h = world.height;
    this.stride = this.w + 1;
    this.tileW = tileW;
    this.tileH = tileH;
    this.slabDepth = slabDepth;

    const count = (this.w + 1) * (this.h + 1);
    this.relHeights = new Float32Array(count);
    const wl = world.waterLevel || 0;
    let maxH = 0;
    for (let k = 0; k < count; k++) {
      const rh = world.heights[k] - wl;
      this.relHeights[k] = rh;
      if (rh > maxH) maxH = rh;
    }
    this._maxRelH = maxH;

    this._buildBiomeFields();
    this._buildLightingFields();
    this._extractFeatures();
  }

  _buildBiomeFields() {
    const w = this.w;
    const h = this.h;
    const sw = this.stride;
    const count = sw * (h + 1);

    const rawWater = new Float32Array(count);
    const rawSand = new Float32Array(count);
    const rawForest = new Float32Array(count);
    const rawMountain = new Float32Array(count);
    const rawFire = new Float32Array(count);

    const tileNearWater = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const t = this.world.getTile(x, y);
        if (t !== "water" && t !== "deepWater") continue;
        for (let dy = -3; dy <= 3; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -3; dx <= 3; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= w) continue;
            tileNearWater[ny * w + nx] = 1;
          }
        }
      }
    }

    let hasFire = false;
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        let wt = 0, sa = 0, fo = 0, mo = 0, fi = 0, n = 0;
        for (let oy = -1; oy <= 0; oy++) {
          const ty = j + oy;
          if (ty < 0 || ty >= h) continue;
          for (let ox = -1; ox <= 0; ox++) {
            const tx = i + ox;
            if (tx < 0 || tx >= w) continue;
            const tile = this.world.getTile(tx, ty);
            if (!tile) continue;
            n++;
            if (tile === "water" || tile === "deepWater") wt += 1;
            else if (tile === "sand") { if (tileNearWater[ty * w + tx]) sa += 1; }
            else if (tile === "forest") fo += 1;
            else if (tile === "mountain") mo += 1;
            else if (tile === "fire") { fi += 1; hasFire = true; }
          }
        }
        const inv = n > 0 ? 1 / n : 1;
        const idx = j * sw + i;
        rawWater[idx] = wt > 0 ? 1 : 0;
        rawSand[idx] = sa * inv;
        rawForest[idx] = fo * inv;
        rawMountain[idx] = mo * inv;
        rawFire[idx] = fi * inv;
      }
    }

    const dilWater = new Float32Array(count);
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        let m = 0;
        for (let dj = -1; dj <= 1; dj++) {
          const nj = clamp(j + dj, 0, h);
          for (let di = -1; di <= 1; di++) {
            const ni = clamp(i + di, 0, w);
            const v = rawWater[nj * sw + ni];
            if (v > m) m = v;
          }
        }
        dilWater[j * sw + i] = m;
      }
    }

    this.waterMask = blurField(dilWater, w, h, 2);
    this.sandField = blurField(rawSand, w, h, 2);
    this.forestField = blurField(rawForest, w, h, 3);
    this.mountainField = blurField(rawMountain, w, h, 2);
    this.fireField = hasFire ? blurField(rawFire, w, h, 1) : null;

    this.biomePacked = new Float32Array(count * 4);
    this.surfHeights = new Float32Array(count);
    for (let k = 0; k < count; k++) {
      const o = k << 2;
      this.biomePacked[o] = this.forestField[k];
      this.biomePacked[o + 1] = this.sandField[k];
      this.biomePacked[o + 2] = this.mountainField[k];
      this.biomePacked[o + 3] = this.waterMask[k];

      const rh = this.relHeights[k];
      if (rh < 0 && this.waterMask[k] > 0.08) {
        this.surfHeights[k] = rh * (1 - smoothstep(0.08, 0.34, this.waterMask[k]));
      } else {
        this.surfHeights[k] = rh;
      }
    }
  }

  _buildLightingFields() {
    const w = this.w;
    const h = this.h;
    const sw = this.stride;
    const count = sw * (h + 1);
    const dhdxArr = new Float32Array(count);
    const dhdyArr = new Float32Array(count);
    const shadow = new Float32Array(count);
    const ao = new Float32Array(count);
    const rh = this.relHeights;

    for (let j = 0; j <= h; j++) {
      const jm = (j > 0 ? j - 1 : 0) * sw;
      const jc = j * sw;
      const jp = (j < h ? j + 1 : h) * sw;
      const dyDiv = j > 0 && j < h ? 0.5 : 1.0;
      for (let i = 0; i <= w; i++) {
        const im = i > 0 ? i - 1 : 0;
        const ip = i < w ? i + 1 : w;
        const dxDiv = i > 0 && i < w ? 0.5 : 1.0;
        dhdxArr[jc + i] = (rh[jc + ip] - rh[jc + im]) * dxDiv;
        dhdyArr[jc + i] = (rh[jp + i] - rh[jm + i]) * dyDiv;
      }
    }
    const smoothDx = blurField(dhdxArr, w, h, 1);
    const smoothDy = blurField(dhdyArr, w, h, 1);

    const stepX = SUN_DIR.x * 0.78;
    const stepY = SUN_DIR.y * 0.78;
    const stepH = 4.6;
    const steps = 14;

    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const idx = j * sw + i;
        const h0 = rh[idx] > 0 ? rh[idx] : 0;

        let sh = 1.0;
        let rx = i;
        let ry = j;
        let rayH = h0 + 0.35;
        for (let s = 1; s <= steps; s++) {
          rx += stepX;
          ry += stepY;
          rayH += stepH;
          if (rx < 0 || ry < 0 || rx > w || ry > h) break;
          const th = this.fastHeightAt(rx, ry);
          const diff = th - rayH;
          if (diff > 0) {
            const occ = clamp(diff / (1.8 + s * 0.45), 0, 1);
            const cand = 1 - occ * 0.54;
            if (cand < sh) sh = cand;
          }
        }
        shadow[idx] = sh;

        let sum = 0;
        let cnt = 0;
        for (let dj = -2; dj <= 2; dj += 2) {
          const nj = j + dj;
          if (nj < 0 || nj > h) continue;
          const rj = nj * sw;
          for (let di = -2; di <= 2; di += 2) {
            if (di === 0 && dj === 0) continue;
            const ni = i + di;
            if (ni < 0 || ni > w) continue;
            const v = rh[rj + ni];
            sum += v > 0 ? v : 0;
            cnt++;
          }
        }
        const avg = cnt > 0 ? sum / cnt : h0;
        ao[idx] = clamp(1.0 - (avg - h0) * 0.028, 0.78, 1.08);
      }
    }

    const smoothShadow = blurField(shadow, w, h, 1);
    const smoothAo = blurField(ao, w, h, 1);

    this.shadowField = smoothShadow;
    this.aoField = smoothAo;
    this.lightPacked = new Float32Array(count * 4);
    for (let k = 0; k < count; k++) {
      const o = k << 2;
      this.lightPacked[o] = smoothDx[k];
      this.lightPacked[o + 1] = smoothDy[k];
      this.lightPacked[o + 2] = smoothShadow[k];
      this.lightPacked[o + 3] = smoothAo[k];
    }
  }

  /**
   * Pra-hitung kontur pantai, sampel air, alang-alang, rumput bergoyang, dan
   * tepi hutan lengkap dengan koordinat layar dunianya -> 0 komputasi berat
   * saat animasi per frame.
   */
  _extractFeatures() {
    const w = this.w;
    const h = this.h;
    const tw = this.tileW;
    const th = this.tileH;
    const halfW = tw * 0.5;
    const halfH = th * 0.5;

    this.shorePoints = [];
    this.waterSamples = [];
    this.forestEdges = [];
    this.meadowTufts = [];
    this.shoreReeds = [];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tile = this.world.getTile(x, y);
        const wm = this.sampleField(this.waterMask, x + 0.5, y + 0.5);

        if (wm > 0.14) {
          for (let sy = 0; sy < 2; sy++) {
            for (let sx = 0; sx < 2; sx++) {
              const fx = x + 0.25 + sx * 0.5;
              const fy = y + 0.25 + sy * 0.5;
              const lwm = this.sampleField(this.waterMask, fx, fy);
              if (lwm < 0.2) continue;
              const rh = this.fastHeightAt(fx, fy);

              if (rh < -0.25) {
                if (sx === 0 && sy === 0) {
                  const gx = this.fastHeightAt(fx + 0.5, fy) - this.fastHeightAt(fx - 0.5, fy);
                  const gy = this.fastHeightAt(fx, fy + 0.5) - this.fastHeightAt(fx, fy - 0.5);
                  const gLen = Math.sqrt(gx * gx + gy * gy);
                  const isRiver = -rh < 3.6 && gLen > 0.35;
                  const flowX = gLen > 0.05 ? -gx / gLen : 0.7;
                  const flowY = gLen > 0.05 ? -gy / gLen : 0.7;
                  const fSx = (flowX - flowY) * halfW;
                  const fSy = (flowX + flowY) * halfH;
                  const fLen = Math.sqrt(fSx * fSx + fSy * fSy) || 1;
                  const sp = tileToScreen(x + 0.5, y + 0.5, tw, th);
                  this.waterSamples.push({
                    fx: x + 0.5,
                    fy: y + 0.5,
                    sx: sp.x,
                    sy: sp.y,
                    depth: -rh,
                    flowUx: fSx / fLen,
                    flowUy: fSy / fLen,
                    seed: (x + 0.5) * 13.7 + (y + 0.5) * 29.3,
                    isRiver,
                  });
                }
              } else if (rh >= -0.35 && rh <= 0.65) {
                const gx = (this.fastHeightAt(fx + 0.25, fy) - this.fastHeightAt(fx - 0.25, fy)) * 2;
                const gy = (this.fastHeightAt(fx, fy + 0.25) - this.fastHeightAt(fx, fy - 0.25)) * 2;
                const gLen = Math.sqrt(gx * gx + gy * gy);
                if (gLen > 0.15) {
                  const shift = clamp(rh / gLen, -0.35, 0.35);
                  const nx = -gx / gLen;
                  const ny = -gy / gLen;
                  const cfx = clamp(fx + nx * shift, 0.2, w - 0.2);
                  const cfy = clamp(fy + ny * shift, 0.2, h - 0.2);
                  const sp = tileToScreen(cfx, cfy, tw, th);
                  // Arah singgung pantai & arah gerak ombak dalam piksel dunia
                  const txVec = -ny;
                  const tyVec = nx;
                  const tanSx = (txVec - tyVec) * halfW;
                  const tanSy = (txVec + tyVec) * halfH;
                  const tanLen = Math.sqrt(tanSx * tanSx + tanSy * tanSy) || 1;
                  const nSx = (nx - ny) * halfW;
                  const nSy = (nx + ny) * halfH;
                  const phase = cfx * 0.85 + cfy * 1.25;

                  this.shorePoints.push({
                    fx: cfx,
                    fy: cfy,
                    sx: sp.x,
                    sy: sp.y,
                    nx,
                    ny,
                    nSx,
                    nSy,
                    tanUx: tanSx / tanLen,
                    tanUy: tanSy / tanLen,
                    phase,
                  });

                  // Alang-alang berkelompok alami di sisi darat pantai
                  const clump = Math.sin(cfx * 0.7 + cfy * 0.9);
                  if (clump > 0.22 && (this.shorePoints.length % 3 === 0)) {
                    const rx = cfx - nx * 0.18;
                    const ry = cfy - ny * 0.18;
                    const rHgt = this.fastSurfaceHeightAt(rx, ry);
                    const rsp = tileToScreen(rx, ry, tw, th);
                    this.shoreReeds.push({
                      fx: rx,
                      fy: ry,
                      sx: rsp.x,
                      sy: rsp.y - rHgt,
                      phase,
                      hasCattail: clump > 0.55,
                    });
                  }
                }
              }
            }
          }
        }

        // Pra-bangun rumpun rumput & bunga liar bergoyang di padang/hutan
        if (tile === "grass" || tile === "forest") {
          const n0 = hash2d(x, y, 71);
          if (n0 > 0.48) {
            const count = tile === "grass" && n0 > 0.78 ? 2 : 1;
            for (let k = 0; k < count; k++) {
              const fx = x + 0.14 + hash2d(x + k * 13, y, 73 + k) * 0.72;
              const fy = y + 0.14 + hash2d(x, y + k * 17, 79 + k) * 0.72;
              const lwm = this.sampleField(this.waterMask, fx, fy);
              const hgt = this.fastSurfaceHeightAt(fx, fy);
              if (lwm > 0.14 && hgt <= 0.45) continue;
              const sp = tileToScreen(fx, fy, tw, th);
              const isLit = tile === "grass" && hash2d(x, y + k, 89) > 0.45;
              const flower = tile === "grass" && k === 0 && n0 > 0.85 ? (n0 > 0.93 ? 2 : 1) : 0;
              this.meadowTufts.push({
                fx,
                fy,
                sx: sp.x,
                sy: sp.y - hgt,
                h: 4.4 + hash2d(x + k, y, 83) * 3.6,
                isLit,
                flower,
              });
            }
          }
        }

        // Tepi hutan untuk kupu-kupu & kunang-kunang
        const fo = this.sampleField(this.forestField, x + 0.5, y + 0.5);
        if (fo > 0.22 && fo < 0.72 && ((x * 7 + y * 13) % 5 === 0)) {
          const fx = x + 0.5;
          const fy = y + 0.5;
          const sp = tileToScreen(fx, fy, tw, th);
          this.forestEdges.push({
            fx,
            fy,
            sx: sp.x,
            sy: sp.y - this.fastSurfaceHeightAt(fx, fy),
          });
        }
      }
    }
  }

  /** Sampling bilinear cepat pada grid (w+1) x (h+1). */
  sampleField(arr, fx, fy) {
    const w = this.w;
    const h = this.h;
    const x = fx < 0 ? 0 : fx >= w ? w - 1e-4 : fx;
    const y = fy < 0 ? 0 : fy >= h ? h - 1e-4 : fy;
    const x0 = x | 0;
    const y0 = y | 0;
    const tx = x - x0;
    const ty = y - y0;
    const sw = this.stride;
    const r0 = y0 * sw + x0;
    const r1 = r0 + sw;
    const a = arr[r0] + (arr[r0 + 1] - arr[r0]) * tx;
    const b = arr[r1] + (arr[r1 + 1] - arr[r1]) * tx;
    return a + (b - a) * ty;
  }

  /** Tinggi bilinear cepat (relatif air). */
  fastHeightAt(fx, fy) {
    return this.sampleField(this.relHeights, fx, fy);
  }

  /** Tinggi permukaan tampak cepat (bilinear dari surfHeights). */
  fastSurfaceHeightAt(fx, fy) {
    return this.sampleField(this.surfHeights, fx, fy);
  }

  /** Tinggi bikubik Catmull-Rom (C1 halus). */
  rawHeightAt(fx, fy) {
    const w = this.w;
    const h = this.h;
    const x = fx < 0 ? 0 : fx >= w ? w - 1e-4 : fx;
    const y = fy < 0 ? 0 : fy >= h ? h - 1e-4 : fy;
    const ix = x | 0;
    const iy = y | 0;
    const tx = x - ix;
    const ty = y - iy;

    const tx2 = tx * tx;
    const tx3 = tx2 * tx;
    const wx0 = -0.5 * tx3 + tx2 - 0.5 * tx;
    const wx1 = 1.5 * tx3 - 2.5 * tx2 + 1.0;
    const wx2 = -1.5 * tx3 + 2.0 * tx2 + 0.5 * tx;
    const wx3 = 0.5 * tx3 - 0.5 * tx2;

    const ty2 = ty * ty;
    const ty3 = ty2 * ty;
    const wy0 = -0.5 * ty3 + ty2 - 0.5 * ty;
    const wy1 = 1.5 * ty3 - 2.5 * ty2 + 1.0;
    const wy2 = -1.5 * ty3 + 2.0 * ty2 + 0.5 * ty;
    const wy3 = 0.5 * ty3 - 0.5 * ty2;

    const sw = this.stride;
    const rh = this.relHeights;
    const x0 = ix > 0 ? ix - 1 : 0;
    const x1 = ix;
    const x2 = ix < w ? ix + 1 : w;
    const x3 = ix + 2 <= w ? ix + 2 : w;

    const y0 = (iy > 0 ? iy - 1 : 0) * sw;
    const y1 = iy * sw;
    const y2 = (iy < h ? iy + 1 : h) * sw;
    const y3 = (iy + 2 <= h ? iy + 2 : h) * sw;

    const r0 = rh[y0 + x0] * wx0 + rh[y0 + x1] * wx1 + rh[y0 + x2] * wx2 + rh[y0 + x3] * wx3;
    const r1 = rh[y1 + x0] * wx0 + rh[y1 + x1] * wx1 + rh[y1 + x2] * wx2 + rh[y1 + x3] * wx3;
    const r2 = rh[y2 + x0] * wx0 + rh[y2 + x1] * wx1 + rh[y2 + x2] * wx2 + rh[y2 + x3] * wx3;
    const r3 = rh[y3 + x0] * wx0 + rh[y3 + x1] * wx1 + rh[y3 + x2] * wx2 + rh[y3 + x3] * wx3;

    return r0 * wy0 + r1 * wy1 + r2 * wy2 + r3 * wy3;
  }

  /** Tinggi permukaan tampak (air datar di 0 dalam cekungan air). */
  surfaceHeightAt(fx, fy) {
    return this.fastSurfaceHeightAt(fx, fy);
  }

  heightAt(fx, fy) {
    return this.fastSurfaceHeightAt(fx, fy);
  }

  /** Batas piksel dunia penuh pulau (termasuk bukit & tebal slab). */
  worldPixelBounds() {
    const hw = this.tileW * 0.5;
    const hh = this.tileH * 0.5;
    return {
      minX: Math.floor(-this.h * hw - 8),
      maxX: Math.ceil(this.w * hw + 8),
      minY: Math.floor(-this._maxRelH - 12),
      maxY: Math.ceil((this.w + this.h) * hh + this.slabDepth + 12),
    };
  }
}

/** Ambil atau bangun TerrainSurface yang di-cache untuk versi dunia ini. */
export function getTerrainSurface(world, tileW = 64, tileH = 32, slabDepth = 30) {
  let surf = SURFACE_CACHE.get(world);
  if (!surf || surf.version !== world.version || surf.tileW !== tileW || surf.tileH !== tileH) {
    surf = new TerrainSurface(world, tileW, tileH, slabDepth);
    SURFACE_CACHE.set(world, surf);
  }
  return surf;
}

// ---------------------------------------------------------------------------
// Rasterizer piksel kontinu (dioptimasi tinggi: LUT ter-inline + Uint32Array)
// ---------------------------------------------------------------------------

export function rasterizeTerrainRect(surface, out, width, height, worldX0, worldY0, scale = 1) {
  const w = surface.w;
  const h = surface.h;
  const sw = surface.stride;
  const wLim = w - 1e-4;
  const hLim = h - 1e-4;
  const halfW = surface.tileW * 0.5;
  const halfH = surface.tileH * 0.5;
  const invHalfW = 1 / halfW;
  const invHalfH = 1 / halfH;
  const invScale = 1 / scale;
  const slabDepth = surface.slabDepth;
  const invWorldSpan = 1 / Math.max(1, w + h);

  const relH = surface.relHeights;
  const surfH = surface.surfHeights;
  const biomeP = surface.biomePacked;
  const lightP = surface.lightPacked;
  const fireField = surface.fireField;
  const fbmLut = FBM_LUT;
  const grainLut = GRAIN_LUT;
  const noiseLut = NOISE_LUT;

  const sunX = SUN_DIR.x;
  const sunY = SUN_DIR.y;
  const sunZ = SUN_DIR.z;
  const dvStep = invScale * invHalfH;

  const out32 = IS_LITTLE_ENDIAN && (out.byteOffset & 3) === 0
    ? new Uint32Array(out.buffer, out.byteOffset, width * height)
    : null;

  for (let px = 0; px < width; px++) {
    const wx = worldX0 + (px + 0.5) * invScale;
    const u = wx * invHalfW;

    const vMin = u < 0 ? -u : u;
    const vMaxA = 2 * w - u;
    const vMaxB = 2 * h + u;
    const vMax = vMaxA < vMaxB ? vMaxA : vMaxB;
    if (vMin > vMax) continue;

    const txTop = 0.5 * (u + vMin);
    const tyTop = 0.5 * (vMin - u);
    const wyTop = vMin * halfH - surface.fastSurfaceHeightAt(txTop, tyTop);

    const txBot = 0.5 * (u + vMax);
    const tyBot = 0.5 * (vMax - u);
    const wyBot = vMax * halfH - surface.fastSurfaceHeightAt(txBot, tyBot);
    const slabEnd = wyBot + slabDepth;
    const isEastSlab = vMaxA < vMaxB;

    let pyStart = Math.floor((wyTop - worldY0) * scale - 1);
    let pyEnd = Math.ceil((slabEnd - worldY0) * scale + 1);
    if (pyStart < 0) pyStart = 0;
    if (pyEnd > height - 1) pyEnd = height - 1;
    if (pyStart > pyEnd) continue;

    let v = (worldY0 + (pyStart + 0.5) * invScale) * invHalfH;
    if (v < vMin) v = vMin;
    else if (v > vMax) v = vMax;
    let initialized = false;

    for (let py = pyStart; py <= pyEnd; py++) {
      const wy = worldY0 + (py + 0.5) * invScale;
      if (wy < wyTop - 0.6 || wy > slabEnd + 0.6) continue;

      const pixPos = py * width + px;

      // ---------------------------------------------------------------
      // 1) Dinding potongan geologi 3D di tepi selatan/timur pulau
      // ---------------------------------------------------------------
      if (wy > wyBot) {
        const d = wy - wyBot;
        const tSlab = d / slabDepth;
        const lat = isEastSlab ? tyBot : txBot;
        const nXi = Math.floor(lat * 0.7 + 3.1) & 255;
        const nYi = (Math.floor(d * 0.1) & 255) << 8;
        const ds = d + (noiseLut[nYi | nXi] - 0.5) * 3.0;
        const gXi = Math.floor(lat * 5.6) & 255;
        const gYi = (Math.floor(d * 1.5) & 255) << 8;
        const grain = (grainLut[gYi | gXi] - 0.5) * 30;
        const bXi = Math.floor(lat * 1.9) & 255;
        const bYi = (Math.floor(ds * 1.25) & 255) << 8;
        const strata = (fbmLut[bYi | bXi] - 0.5) * 28;

        let sr, sg, sb;
        if (ds < 3.2) {
          // Bibir rumput menjuntai + akar halus
          const gm = 1 - (ds < 0 ? 0 : ds > 3.2 ? 1 : ds / 3.2);
          sr = 78 + gm * 28 + grain * 0.35;
          sg = 100 + gm * 34 + grain * 0.35;
          sb = 44 + gm * 10 + grain * 0.2;
        } else if (ds < 8.6) {
          // Lapisan humus & tanah gembur gelap
          sr = 88 + strata * 0.3 + grain * 0.55;
          sg = 64 + strata * 0.22 + grain * 0.45;
          sb = 42 + strata * 0.16 + grain * 0.34;
        } else if (ds < 16.5) {
          // Lapisan tanah liat & sedimen hangat
          sr = 128 + strata * 0.9 + grain * 0.48;
          sg = 96 + strata * 0.65 + grain * 0.4;
          sb = 66 + strata * 0.42 + grain * 0.3;
        } else {
          // Batuan dasar berlapis (slate/limestone)
          const crack = Math.sin(ds * 1.5 + strata * 0.12) * 7;
          sr = 96 + strata * 0.55 + crack + grain * 0.58;
          sg = 92 + strata * 0.52 + crack + grain * 0.54;
          sb = 82 + strata * 0.45 + crack * 0.8 + grain * 0.45;
        }

        const overhangShadow = ds < 5.5 && ds >= 2.6 ? 0.86 : 1.0;
        const k = (isEastSlab ? 0.72 : 0.95) * overhangShadow * (1 - tSlab * 0.3);
        const rr = sr * k;
        const gg = sg * k;
        const bb = sb * k;
        const aa = wy > slabEnd - 0.8 ? clamp((slabEnd + 0.4 - wy) / 1.2, 0, 1) * 255 : 255;
        const ri = rr < 0 ? 0 : rr > 255 ? 255 : rr | 0;
        const gi = gg < 0 ? 0 : gg > 255 ? 255 : gg | 0;
        const bi = bb < 0 ? 0 : bb > 255 ? 255 : bb | 0;
        const ai = aa | 0;
        if (out32) {
          out32[pixPos] = (ai << 24) | (bi << 16) | (gi << 8) | ri;
        } else {
          const pIdx = pixPos << 2;
          out[pIdx] = ri; out[pIdx + 1] = gi; out[pIdx + 2] = bi; out[pIdx + 3] = ai;
        }
        continue;
      }

      // ---------------------------------------------------------------
      // 2) Proyeksi terbalik kontinu (wx, wy) -> (tx, ty)
      // ---------------------------------------------------------------
      if (initialized) v += dvStep;
      const iters = initialized ? 2 : 4;
      for (let it = 0; it < iters; it++) {
        if (v < vMin) v = vMin;
        else if (v > vMax) v = vMax;
        let qx = 0.5 * (u + v);
        let qy = 0.5 * (v - u);
        if (qx < 0) qx = 0; else if (qx > wLim) qx = wLim;
        if (qy < 0) qy = 0; else if (qy > hLim) qy = hLim;
        const ix0 = qx | 0;
        const iy0 = qy | 0;
        const fx0 = qx - ix0;
        const fy0 = qy - iy0;
        const rr0 = iy0 * sw + ix0;
        const rr1 = rr0 + sw;
        const ha = surfH[rr0] + (surfH[rr0 + 1] - surfH[rr0]) * fx0;
        const hb = surfH[rr1] + (surfH[rr1 + 1] - surfH[rr1]) * fx0;
        v = (wy + ha + (hb - ha) * fy0) * invHalfH;
      }
      if (v < vMin) v = vMin;
      else if (v > vMax) v = vMax;
      initialized = true;

      let tx = 0.5 * (u + v);
      let ty = 0.5 * (v - u);
      if (tx < 0) tx = 0; else if (tx > wLim) tx = wLim;
      if (ty < 0) ty = 0; else if (ty > hLim) ty = hLim;

      const ix = tx | 0;
      const iy = ty | 0;
      const fx = tx - ix;
      const fy = ty - iy;
      const r0 = iy * sw + ix;
      const r1 = r0 + sw;

      const e0 = relH[r0] + (relH[r0 + 1] - relH[r0]) * fx;
      const e1 = relH[r1] + (relH[r1 + 1] - relH[r1]) * fx;
      const elev = e0 + (e1 - e0) * fy;

      const l00 = r0 << 2;
      const l10 = l00 + 4;
      const l01 = r1 << 2;
      const l11 = l01 + 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const dhdx = lightP[l00] * w00 + lightP[l10] * w10 + lightP[l01] * w01 + lightP[l11] * w11;
      const dhdy = lightP[l00 + 1] * w00 + lightP[l10 + 1] * w10 + lightP[l01 + 1] * w01 + lightP[l11 + 1] * w11;
      const castShadow = lightP[l00 + 2] * w00 + lightP[l10 + 2] * w10 + lightP[l01 + 2] * w01 + lightP[l11 + 2] * w11;
      const ao = lightP[l00 + 3] * w00 + lightP[l10 + 3] * w10 + lightP[l01 + 3] * w01 + lightP[l11 + 3] * w11;
      const wm = biomeP[l00 + 3] * w00 + biomeP[l10 + 3] * w10 + biomeP[l01 + 3] * w01 + biomeP[l11 + 3] * w11;

      // ---------------------------------------------------------------
      // 3) Tekstur LUT ter-inline (bilinear cepat, diputar non-ortogonal)
      // ---------------------------------------------------------------
      // nMacro: rotasi ~37 deg, skala 1.12
      const mx = (tx * 0.8 + ty * 0.6) * 1.12;
      const my = (-tx * 0.6 + ty * 0.8) * 1.12;
      const mxi = Math.floor(mx);
      const myi = Math.floor(my);
      const mfx = mx - mxi;
      const mfy = my - myi;
      const mx0 = mxi & 255;
      const mx1 = (mx0 + 1) & 255;
      const my0 = (myi & 255) << 8;
      const my1 = ((myi + 1) & 255) << 8;
      const ma = fbmLut[my0 | mx0] + (fbmLut[my0 | mx1] - fbmLut[my0 | mx0]) * mfx;
      const mb = fbmLut[my1 | mx0] + (fbmLut[my1 | mx1] - fbmLut[my1 | mx0]) * mfx;
      const nMacro = ma + (mb - ma) * mfy;

      // nMid: rotasi berbeda + offset untuk domain warp Y & mottling
      const dx2 = (tx * 0.48 - ty * 0.877) * 3.5 + 41.2;
      const dy2 = (tx * 0.877 + ty * 0.48) * 3.5 + 19.8;
      const dxi = Math.floor(dx2);
      const dyi = Math.floor(dy2);
      const dfx = dx2 - dxi;
      const dfy = dy2 - dyi;
      const dx0 = dxi & 255;
      const dx1 = (dx0 + 1) & 255;
      const dy0 = (dyi & 255) << 8;
      const dy1 = ((dyi + 1) & 255) << 8;
      const da = fbmLut[dy0 | dx0] + (fbmLut[dy0 | dx1] - fbmLut[dy0 | dx0]) * dfx;
      const db = fbmLut[dy1 | dx0] + (fbmLut[dy1 | dx1] - fbmLut[dy1 | dx0]) * dfx;
      const nMid = da + (db - da) * dfy;

      // Butiran tajam mikro (1 lookup langsung -> sangat cepat & renyah)
      const g1x = Math.floor((tx * 0.88 - ty * 0.47) * 14.0) & 255;
      const g1y = (Math.floor((tx * 0.47 + ty * 0.88) * 14.0) & 255) << 8;
      const nGrain = grainLut[g1y | g1x];
      const g2x = Math.floor((tx * 0.55 + ty * 0.83) * 26.0 + 7.3) & 255;
      const g2y = (Math.floor((-tx * 0.83 + ty * 0.55) * 26.0 + 13.7) & 255) << 8;
      const nBlade = grainLut[g2y | g2x];

      // Domain warping bioma (memutus seluruh garis 45 derajat)
      let wtx = tx + (nMacro - 0.5) * 1.6 + (nMid - 0.5) * 0.45;
      let wty = ty + (nMid - 0.5) * 1.45 - (nMacro - 0.5) * 0.55;
      if (wtx < 0) wtx = 0; else if (wtx > wLim) wtx = wLim;
      if (wty < 0) wty = 0; else if (wty > hLim) wty = hLim;

      const wix = wtx | 0;
      const wiy = wty | 0;
      const wfx = wtx - wix;
      const wfy = wty - wiy;
      const wr0 = (wiy * sw + wix) << 2;
      const wr1 = wr0 + (sw << 2);
      const bw00 = (1 - wfx) * (1 - wfy);
      const bw10 = wfx * (1 - wfy);
      const bw01 = (1 - wfx) * wfy;
      const bw11 = wfx * wfy;

      const bForest = biomeP[wr0] * bw00 + biomeP[wr0 + 4] * bw10 + biomeP[wr1] * bw01 + biomeP[wr1 + 4] * bw11;
      const bSand = biomeP[wr0 + 1] * bw00 + biomeP[wr0 + 5] * bw10 + biomeP[wr1 + 1] * bw01 + biomeP[wr1 + 5] * bw11;
      const bMount = biomeP[wr0 + 2] * bw00 + biomeP[wr0 + 6] * bw10 + biomeP[wr1 + 2] * bw01 + biomeP[wr1 + 6] * bw11;

      const slopeSq = dhdx * dhdx + dhdy * dhdy;

      // --- A) Padang rumput & tanah alami berlapis
      const elevNorm = elev <= 0 ? 0 : elev >= 36 ? 1 : elev * 0.02778;
      const lush = nMacro * 0.64 + (1 - elevNorm) * 0.36;
      const micro = (nGrain - 0.5) * 20 + (nBlade - 0.5) * 16;
      const clump = (nMid - 0.5) * 26;
      let r = 122 - lush * 32 + clump * 0.85 + micro * 0.78;
      let g = 154 - lush * 16 + clump * 1.05 + micro * 1.02;
      let b = 66 - lush * 12 + clump * 0.42 + micro * 0.42;

      // Bercak tanah humus subur / tanah cokelat alami di padang & kaki bukit
      if (nMid < 0.37 && bForest < 0.68 && bSand < 0.25) {
        const loam = smoothstep(0.37, 0.14, nMid) * 0.54;
        const soilPebble = nGrain > 0.86 ? -14 : 0;
        r += (118 + micro * 0.85 + soilPebble - r) * loam;
        g += (94 + micro * 0.68 + soilPebble * 0.8 - g) * loam;
        b += (60 + micro * 0.45 + soilPebble * 0.6 - b) * loam;
      }

      if (elev > 6 && nMacro > 0.56 && bForest < 0.8) {
        const dryPatch = smoothstep(0.56, 0.86, nMacro) * smoothstep(6, 22, elev) * (1 - bForest);
        r += (166 - r) * dryPatch * 0.48;
        g += (154 - g) * dryPatch * 0.38;
        b += (88 - b) * dryPatch * 0.38;
      }

      if (nBlade > 0.85 && nMid > 0.56 && bForest < 0.35 && bSand < 0.2) {
        const fl = (nBlade - 0.85) * 4.5;
        r += (224 - r) * fl * 0.38;
        g += (216 - g) * fl * 0.36;
        b += (144 - b) * fl * 0.30;
      }

      // --- B) Lantai hutan berlumut, tanah gelap & serasah daun hangat
      if (bForest > 0.01) {
        const fw = smoothstep(0.05, 0.82, bForest);
        const moss = smoothstep(0.42, 0.82, nMid);
        const litter = smoothstep(0.42, 0.16, nMid) * 0.70;
        const fr = 56 + moss * 14 + litter * 42 + micro * 0.72;
        const fg = 92 - moss * 8 - litter * 16 + micro * 0.82;
        const fb = 38 + moss * 3 - litter * 6 + micro * 0.38;
        r += (fr - r) * fw;
        g += (fg - g) * fw;
        b += (fb - b) * fw;
      }

      // --- C) Lereng bukit curam, tanah tersingkap & bebatuan gunung berlapis
      let rockW = bMount > 0.10 ? smoothstep(0.10, 0.74, bMount) : 0;
      let steepSoil = 0;
      if (slopeSq > 6.25) { // slope > 2.5
        const slope = Math.sqrt(slopeSq);
        steepSoil = smoothstep(2.5, 5.4, slope) * 0.54;
        if (slope > 3.8) {
          rockW = clamp(rockW + smoothstep(3.8, 7.0, slope) * 0.68, 0, 1);
        }
        if (steepSoil > 0.01 && rockW < 0.85) {
          r += (120 + micro * 0.85 - r) * steepSoil * 0.66;
          g += (98 + micro * 0.72 - g) * steepSoil * 0.66;
          b += (68 + micro * 0.52 - b) * steepSoil * 0.66;
        }
      }
      if (rockW > 0.01) {
        const strata = Math.sin(elev * 0.62 + nMacro * 3.4) * 9;
        const rk = 130 + strata + (nMid - 0.5) * 20 + micro * 1.1;
        r += (rk + 5 - r) * rockW;
        g += (rk + 1 - g) * rockW;
        b += (rk - 7 - b) * rockW;
      }

      // --- D) Pasir pantai, kerikil halus & tanah basah dekat perairan
      let sandW = bSand > 0.10 ? smoothstep(0.10, 0.74, bSand) : 0;
      if (wm > 0.1 && elev < 3.0) {
        const nearShoreSand = smoothstep(2.6, -0.1, elev + (nMid - 0.5) * 0.75) * smoothstep(0.1, 0.55, wm) * 0.94;
        if (nearShoreSand > sandW) sandW = nearShoreSand;
      }
      if (sandW > 0.01) {
        const pebble = nGrain > 0.88 ? -16 : 0;
        const sr = 210 + micro * 0.65 + clump * 0.36 + pebble;
        const sg = 192 + micro * 0.60 + clump * 0.32 + pebble;
        const sb = 142 + micro * 0.46 + clump * 0.25 + pebble * 0.8;
        r += (sr - r) * sandW;
        g += (sg - g) * sandW;
        b += (sb - b) * sandW;
      }

      if (wm > 0.14 && elev < 1.4) {
        const wetness = smoothstep(1.4, -0.05, elev + (nGrain - 0.5) * 0.24) * smoothstep(0.14, 0.45, wm);
        const wMul = 1 - wetness * 0.31;
        r *= wMul; g *= wMul * 0.98; b *= wMul * 0.95;
      }

      if (fireField) {
        const bFire = surface.sampleField(fireField, wtx, wty);
        if (bFire > 0.02) {
          const fw = smoothstep(0.08, 0.7, bFire);
          r += (138 + micro - r) * fw;
          g += (64 + micro * 0.5 - g) * fw;
          b += (40 - b) * fw;
        }
      }

      // ---------------------------------------------------------------
      // 4) Pencahayaan matahari + langit hemisfer + pahatan bukit 3D
      // ---------------------------------------------------------------
      const bump = 0.11 + rockW * 0.18 + steepSoil * 0.08;
      const nx = -dhdx * 0.28 + (nBlade - 0.5) * bump;
      const ny = -dhdy * 0.28 + (nGrain - 0.5) * bump;
      const invNLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);
      const nz = invNLen;

      let ndotl = (nx * sunX + ny * sunY + sunZ) * invNLen;
      if (ndotl < 0) ndotl = 0; else if (ndotl > 1) ndotl = 1;
      const crestLift = 1 + elevNorm * 0.08 * ndotl;
      const direct = ndotl * castShadow * 0.96 * crestLift;
      const skyFill = (0.34 + 0.16 * nz) * ao;
      let lr = r * (skyFill * 0.76 + direct * 1.16);
      let lg = g * (skyFill * 0.88 + direct * 1.07);
      let lb = b * (skyFill * 1.06 + direct * 0.91);

      // ---------------------------------------------------------------
      // 5) Permukaan air jernih berlapis kedalaman Beer-Lambert + dasar kerikil
      // ---------------------------------------------------------------
      if (wm > 0.12 && elev < 0.35) {
        const depth = -elev + (nMid - 0.5) * 0.22 + (nGrain - 0.5) * 0.08;
        if (depth > -0.12) {
          const waterEdge = smoothstep(-0.12, 0.22, depth) * smoothstep(0.12, 0.42, wm);
          if (waterEdge > 0.004) {
            const dPos = depth > 0 ? depth : 0;
            const dSq = dPos * dPos;
            const tr = 1 / (1 + dPos * 0.66 + dSq * 0.20);
            const tg = 1 / (1 + dPos * 0.22 + dSq * 0.032);
            const tb = 1 / (1 + dPos * 0.12 + dSq * 0.016);

            // Kaustik halus statis di dasar dangkal agar air tampak sebening kaca
            const caustic = dPos < 2.2
              ? smoothstep(0.58, 0.86, nMid) * (1 - dPos / 2.2) * 18
              : 0;

            const deepT = smoothstep(0.45, 6.4, dPos);
            const scatR = 38 - deepT * 24;
            const scatG = 138 - deepT * 66;
            const scatB = 156 - deepT * 44;

            const wRipple = (nMid - 0.5) * 6 + (nBlade - 0.5) * 3.5;
            const skyRefl = 0.14 + deepT * 0.13;
            const invRefl = 1 - skyRefl;
            let wr = ((lr * 0.88 + 10 + caustic) * tr + scatR * (1 - tr) + wRipple * 0.35) * invRefl + 158 * skyRefl;
            let wg = ((lg * 0.96 + 12 + caustic) * tg + scatG * (1 - tg) + wRipple * 0.60) * invRefl + 208 * skyRefl;
            let wb = ((lb * 0.94 + 8 + caustic * 0.8) * tb + scatB * (1 - tb) + wRipple * 0.80) * invRefl + 232 * skyRefl;

            const wShade = 0.84 + 0.16 * castShadow;
            wr *= wShade; wg *= wShade; wb *= wShade;

            if (dPos < 0.34) {
              const foam = smoothstep(0.34, 0.03, dPos) * smoothstep(0.0, 0.09, dPos) * 0.32 * smoothstep(0.30, 0.72, nMid);
              wr += (244 - wr) * foam;
              wg += (252 - wg) * foam;
              wb += (254 - wb) * foam;
            }

            lr += (wr - lr) * waterEdge;
            lg += (wg - lg) * waterEdge;
            lb += (wb - lb) * waterEdge;
          }
        }
      }

      // ---------------------------------------------------------------
      // 6) Perspektif atmosfer halus + anti-aliasing tepi pulau
      // ---------------------------------------------------------------
      const distNorm = 1 - clamp((tx + ty) * invWorldSpan, 0, 1);
      const haze = distNorm * distNorm * 0.08;
      lr += (208 - lr) * haze;
      lg += (226 - lg) * haze;
      lb += (234 - lb) * haze;

      const alpha = wy < wyTop + 0.8 ? clamp((wy - (wyTop - 0.4)) / 1.2, 0, 1) * 255 : 255;
      const ri = lr < 0 ? 0 : lr > 255 ? 255 : lr | 0;
      const gi = lg < 0 ? 0 : lg > 255 ? 255 : lg | 0;
      const bi = lb < 0 ? 0 : lb > 255 ? 255 : lb | 0;
      const ai = alpha | 0;

      if (out32) {
        out32[pixPos] = (ai << 24) | (bi << 16) | (gi << 8) | ri;
      } else {
        const pIdx = pixPos << 2;
        out[pIdx] = ri; out[pIdx + 1] = gi; out[pIdx + 2] = bi; out[pIdx + 3] = ai;
      }
    }
  }
}
