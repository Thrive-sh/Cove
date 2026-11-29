// src/world/generator.js
// Generator bentang alam 3D: perbukitan halus, lembah sungai, danau, dan
// rimbunan hutan. Tinggi permukaan dihitung di setiap TITIK SUDUT ubin
// (heightmap) sehingga tanah tampak miring & mengalir, bukan bertangga.
//
// Urutan langkah PENTING: semua perubahan tinggi (bukit, danau, sungai, tepi)
// diselesaikan dulu, baru lereng dihaluskan, BARU ubin diketik. Kalau urutan
// ini dibalik, muncul dinding setinggi 60 px di tepi air.
//
// Semua bentuk diturunkan dari seed, jadi dunia yang sama bisa dibuat ulang.
//
// Istilah tinggi: satuan "piksel dunia". 0 = dasar, 60+ = bukit tinggi.

import { smoothNoise } from "../render/iso.js";
import { RNG } from "../core/rng.js";

const isWaterTileType = (t) => t === "water" || t === "deepWater";

/** Rata-rata tinggi 4 titik sudut satu ubin (aturan yang sama dengan renderer). */
function tileAvgHeight(grid, x, y) {
  return (
    (grid.cornerHeight(x, y) +
      grid.cornerHeight(x + 1, y) +
      grid.cornerHeight(x, y + 1) +
      grid.cornerHeight(x + 1, y + 1)) /
    4
  );
}

/**
 * Haluskan lereng: selisih tinggi antar titik sudut bersebelahan dibatasi
 * MAX_STEP. Hasilnya medan "mengalir" seperti bukit alami, bukan bertangga.
 */
function limitSlope(heights, w, h, maxStep = 5, passes = 240) {
  const stride = w + 1;
  for (let pass = 0; pass < passes; pass++) {
    let worst = 0;
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const idx = j * stride + i;
        for (const [di, dj] of [
          [1, 0],
          [0, 1],
        ]) {
          const ni = i + di;
          const nj = j + dj;
          if (ni > w || nj > h) continue;
          const nIdx = nj * stride + ni;
          const diff = heights[nIdx] - heights[idx];
          const abs = Math.abs(diff);
          if (abs <= maxStep) continue;
          if (abs > worst) worst = abs;
          // Geser 35% dari kelebihan tiap iterasi: konvergen cepat, tetap
          // halus (tidak menimbulkan riak karena bertahap).
          const shift = (abs - maxStep) * 0.35;
          const sgn = Math.sign(diff);
          heights[idx] += sgn * shift * 0.5;
          heights[nIdx] -= sgn * shift * 0.5;
        }
      }
    }
    if (worst === 0) break;
  }
}

/**
 * Isi cekungan tertutup (pit) di luar danau dengan menaikkan titik ke rata-rata
 * tetangganya. Dipakai untuk membuang sisa cekungan yang bikin "lubang" di
 * padang rumput setelah lereng dihaluskan.
 */
function flattenStrayPits(heights, w, h, lake, bowlR, passes = 12) {
  const stride = w + 1;
  const keepR = bowlR * 1.35;
  for (let pass = 0; pass < passes; pass++) {
    let changed = false;
    for (let j = 1; j < h; j++) {
      for (let i = 1; i < w; i++) {
        const dx = i - lake.cx;
        const dy = j - lake.cy;
        if (Math.sqrt(dx * dx + dy * dy) < keepR) continue;
        const idx = j * stride + i;
        let sum = 0;
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            if (di === 0 && dj === 0) continue;
            sum += heights[(j + dj) * stride + (i + di)];
          }
        }
        const avg = sum / 8;
        const gap = avg - heights[idx];
        if (gap > 2) {
          heights[idx] += gap * 0.85;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
}

/**
 * Clamp keras: turunkan/naikkan titik agar selisih ke tetangga tidak lebih
 * dari maxStep. Beda dengan limitSlope (diffusion) yang bisa "belajar" dari
 * blok datar besar, clamp ini dijamin konvergen karena setiap titik dipaksa
 * masuk rentang tetangganya.
 */
function clampSlope(heights, w, h, maxStep = 6, passes = 40) {
  const stride = w + 1;
  for (let pass = 0; pass < passes; pass++) {
    let changed = false;
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const idx = j * stride + i;
        let hi = -Infinity;
        let lo = Infinity;
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            if (di === 0 && dj === 0) continue;
            const ni = i + di;
            const nj = j + dj;
            if (ni < 0 || nj < 0 || ni > w || nj > h) continue;
            const v = heights[nj * stride + ni];
            if (v > hi) hi = v;
            if (v < lo) lo = v;
          }
        }
        if (hi === -Infinity) continue;
        const v = heights[idx];
        // Cukup dijaga dalam rentang maxStep dari tetangga, tanpa melonggarkan
        // 2x (pelonggaran itu membuat limiter "belajar" dari blok datar dan
        // meninggalkan tanjakan linear panjang yang terlihat seperti pita).
        const limitHi = lo + maxStep;
        const limitLo = hi - maxStep;
        let next = v;
        if (v > limitHi) next = limitHi;
        else if (v < limitLo) next = limitLo;
        if (next !== v) {
          heights[idx] = next;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
}

export class Generator {
  /**
   * @param {import("./grid.js").Grid} grid
   * @param {object} opts { seed, river }
   */
  static generate(grid, opts = {}) {
    const seed = (opts.seed ?? 1) >>> 0;
    const w = grid.width;
    const h = grid.height;
    const stride = w + 1;

    // ---------------------------------------------------------------------
    // 1. Medan dasar: perbukitan berpunuk (ridged fBm) + punggungan alami.
    // ---------------------------------------------------------------------
    const bumps = [];
    const bumpCount = 9;
    for (let i = 0; i < bumpCount; i++) {
      bumps.push({
        x: 4 + smoothNoise(i * 2.7, 0.5, seed) * (w - 8),
        y: 4 + smoothNoise(0.5, i * 3.1, seed + 1) * (h - 8),
        rx: 5.5 + smoothNoise(i, i, seed + 2) * 8.5,
        ry: 4.5 + smoothNoise(i + 4, i, seed + 5) * 7.5,
        ang: smoothNoise(i, 3.1, seed + 7) * Math.PI,
        amp: 12 + smoothNoise(i, 9, seed + 3) * 20,
      });
    }

    const heights = new Float32Array(stride * (h + 1));

    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        // fBm + ridged noise agar bukit punya punggungan tegas, bukan gundukan bulat rata.
        const n0 = smoothNoise(i * 0.048, j * 0.048, seed + 11);
        const n1 = smoothNoise(i * 0.105, j * 0.105, seed + 12);
        const n2 = smoothNoise(i * 0.22, j * 0.22, seed + 13);
        const ridgeRaw = 1 - Math.abs(smoothNoise(i * 0.065 + 17, j * 0.065 + 9, seed + 19) * 2 - 1);
        const ridge = ridgeRaw * ridgeRaw;
        let height = (n0 * 0.92 + n1 * 0.36 + n2 * 0.12) * 11.5 + ridge * 10.5;

        // Bukit elips memanjang membentuk punggungan & pelana alami.
        for (const b of bumps) {
          const dx = i - b.x;
          const dy = j - b.y;
          const ca = Math.cos(b.ang);
          const sa = Math.sin(b.ang);
          const rx = (dx * ca + dy * sa) / b.rx;
          const ry = (-dx * sa + dy * ca) / b.ry;
          const d2 = rx * rx + ry * ry;
          height += b.amp * Math.exp(-d2 * 0.52);
        }

        // Tepi peta diturunkan perlahan supaya terlihat seperti padang terbuka.
        const edge = Math.min(i, j, w - i, h - j);
        if (edge < 6) {
          const fade = edge / 6;
          height *= 0.35 + 0.65 * fade;
        }

        heights[j * stride + i] = height;
      }
    }

    // Danau selalu berjarak dari tepi (supaya tidak terpotong pengangkatan
    // tepi peta), posisinya diturunkan dari seed, dan ukurannya menyesuaikan peta kecil.
    const prng = new RNG(((seed ^ 0x9e3779b9) >>> 0) || 1);
    const lakeR = Math.min(w, h) * (w < 40 ? 0.165 : 0.132);
    const cxTarget = w * (0.35 + prng.next() * 0.22);
    const cyTarget = h * (0.34 + prng.next() * 0.22);
    const lake = {
      cx: Math.max(lakeR * 2.4, Math.min(w - lakeR * 2.4, cxTarget)),
      cy: Math.max(lakeR * 2.4, Math.min(h - lakeR * 2.4, cyTarget)),
      r: lakeR,
    };

    // ---------------------------------------------------------------------
    // 2. Garis air referensi (sementara). Garis air final dihitung di akhir,
    //    setelah danau & sungai benar-benar terbentuk.
    // ---------------------------------------------------------------------
    const sorted = Array.from(heights).sort((a, b) => a - b);
    const pct = (p) => sorted[Math.floor((sorted.length - 1) * p)];
    const wlRef = pct(0.16) + 0.4;

    // ---------------------------------------------------------------------
    // 3. Tepi peta dikeringkan dulu (di atas garis air) supaya tidak ada
    //    genangan biru di bingkai peta.
    // ---------------------------------------------------------------------
    // Naikkan tepi secara BERTAHAP (bukan dinding datar): titik di tepi
    // dinaikkan penuh, lalu pengangkatan memudar keluar sejauh 6 titik
    // sehingga lereng ke pedalaman tetap landai.
    const lift = new Float32Array((w + 1) * (h + 1));
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const edge = Math.min(i, j, w - i, h - j);
        if (edge > 6) continue;
        const need = wlRef + 1.8 - heights[j * stride + i];
        if (need <= 0) continue;
        const fade = 1 - edge / 7; // 1 di tepi -> 0 di edge 6
        const wgt = fade * fade;
        lift[j * stride + i] = need * wgt;
      }
    }
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        heights[j * stride + i] += lift[j * stride + i];
      }
    }
    // Ratakan sisa lereng setelah pengangkatan tepi.
    limitSlope(heights, w, h, 5, 120);
    // Tepi peta harus benar-benar di atas air: naikkan lagi bila lereng
    // penghalusan menurunkannya.
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const edge = Math.min(i, j, w - i, h - j);
        if (edge > 1) continue;
        const k = j * stride + i;
        if (heights[k] < wlRef + 1.2) heights[k] = wlRef + 1.2;
      }
    }
    limitSlope(heights, w, h, 5, 60);

    // ---------------------------------------------------------------------
    // 4. Haluskan lereng medan dasar.
    // ---------------------------------------------------------------------
    limitSlope(heights, w, h, 5, 120);

    // ---------------------------------------------------------------------
    // 5. Cekungan danau. Digali dengan dasar ABSOLUT: kita ukur median
    //    tinggi di sekitar pusat (bukan minimum, yang bisa menangkap cekungan
    //    lain), lalu gali mangkuk ke bawah nilai itu. Dengan cara ini danau
    //    selalu berada di bawah tanah sekelilingnya, berapa pun tinggi
    //    bukitnya.
    // ---------------------------------------------------------------------
    const bowlR = lake.r * 2.2;
    const ring = [];
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const d = Math.hypot(i - lake.cx, j - lake.cy) / bowlR;
        if (d < 1.6 && d > 0.9) ring.push(heights[j * stride + i]);
      }
    }
    ring.sort((a, b) => a - b);
    const ringLow = ring[Math.floor(ring.length * 0.15)] ?? wlRef;
    const lakeFloor = ringLow - 9;
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const dx = i - lake.cx;
        const dy = j - lake.cy;
        const wobble = (smoothNoise(i * 0.2, j * 0.2, seed + 41) - 0.5) * 0.2;
        const dist = Math.hypot(dx, dy) / bowlR + wobble;
        if (dist >= 1) continue;
        const idx = j * stride + i;
        const t = 1 - dist;
        const wgt = t * t * (3 - 2 * t);
        heights[idx] += (lakeFloor - heights[idx]) * wgt;
      }
    }
    limitSlope(heights, w, h, 4.5, 120);

    // ---------------------------------------------------------------------
    // 6. Sungai: mengalir MENURUN dari danau ke tepi bawah peta. Kalau tidak
    //    ada jalan turun (mentok bukit), alur berhenti — tidak memanjat.
    // ---------------------------------------------------------------------
    const riverBed = new Map(); // idx -> tinggi dasar alur
    if (opts.river !== false) {
      let rx = Math.round(lake.cx);
      let ry = Math.round(lake.cy + lake.r * 0.6);
      let lastH = heights[ry * stride + rx];
      while (ry < h - 2) {
        // Pilih kolom terendah dalam jangkauan meander.
        let bestX = rx;
        let bestH = Infinity;
        for (let off = -3; off <= 3; off++) {
          const ci = rx + off;
          if (ci < 4 || ci > w - 4) continue;
          const hh = heights[ry * stride + ci] + Math.abs(off) * 0.8;
          if (hh < bestH) {
            bestH = hh;
            bestX = ci;
          }
        }
        if (!Number.isFinite(bestH)) break;
        if (bestH > lastH + 1.2) break; // mentok: tidak ada jalan turun
        lastH = bestH;
        rx = bestX;
        // Palung selebar 5 titik, makin dangkal ke tepi alur.
        for (let off = -2; off <= 2; off++) {
          const ci = rx + off;
          if (ci < 3 || ci > w - 3) continue;
          const k = ry * stride + ci;
          const bed = heights[ry * stride + rx] - 2.4 + Math.abs(off) * 0.7;
          const prev = riverBed.get(k);
          if (prev === undefined || bed < prev) riverBed.set(k, bed);
        }
        ry += 1;
      }
      for (const [k, bed] of riverBed) {
        heights[k] = Math.min(heights[k], bed);
      }
    }

    // Haluskan lagi setelah sungai & danau: tidak boleh ada tangga lereng.
    limitSlope(heights, w, h, 4, 200);

    // Isi cekungan liar (pit) di luar danau. Titik yang jauh lebih rendah
    // daripada rata-rata 8 tetangganya dinaikkan supaya tidak ada "lubang"
    // aneh di tengah padang rumput.
    limitSlope(heights, w, h, 4, 120);
    flattenStrayPits(heights, w, h, lake, bowlR, 12);
    limitSlope(heights, w, h, 4, 60);
    clampSlope(heights, w, h, 5, 400);

    // ---------------------------------------------------------------------
    // 6e. Galih danau TERAKHIR, setelah semua penghalusan. Ini menjamin
    //     cekungan tidak ikut terisi oleh clampSlope, sehingga danau selalu
    //     tergenang pada ukuran peta berapa pun.
    // ---------------------------------------------------------------------
    {
      const basinVal = lakeFloor;
      for (let j = 0; j <= h; j++) {
        for (let i = 0; i <= w; i++) {
          const dx = i - lake.cx;
          const dy = j - lake.cy;
          const wobble = (smoothNoise(i * 0.2, j * 0.2, seed + 41) - 0.5) * 0.2;
          const dist = Math.hypot(dx, dy) / bowlR + wobble;
          if (dist >= 1) continue;
          const idx = j * stride + i;
          const t = 1 - dist;
          const wgt = t * t * (3 - 2 * t); // smoothstep
          heights[idx] += (basinVal - heights[idx]) * wgt;
        }
      }
    }

    // ---------------------------------------------------------------------
    // 7. Garis air final: dihitung dari dasar danau, bukan dari persentil
    //    global, supaya danau selalu terisi air tanpa membanjiri peta.
    // ---------------------------------------------------------------------
    let lakeBasin = Infinity;
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        if (Math.hypot(i - lake.cx, j - lake.cy) > bowlR) continue;
        const v = heights[j * stride + i];
        if (v < lakeBasin) lakeBasin = v;
      }
    }
    // Level air danau: seperempat kedalaman mangkuk di atas dasarnya, jadi
    // selalu ada genangan yang cukup tanpa meluap ke bibir.
    // Tepi peta harus selalu di atas air. Cek minimum tinggi di cincin tepi,
    // lalu batasi garis air agar tetap di bawahnya.
    let edgeMin = Infinity;
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        if (Math.min(i, j, w - i, h - j) > 2) continue;
        edgeMin = Math.min(edgeMin, heights[j * stride + i]);
      }
    }
    const lakeLevel = lakeBasin + Math.max(3.6, (lakeFloor - lakeBasin) * 0.5);
    // Kalau tepi ternyata lebih rendah dari level danau, NAIKKAN tepi dengan
    // ramp halus (bukan turunkan air, yang akan mengeringkan danau).
    if (edgeMin < lakeLevel + 1.2) {
      const need = lakeLevel + 1.2 - edgeMin;
      for (let j = 0; j <= h; j++) {
        for (let i = 0; i <= w; i++) {
          const e = Math.min(i, j, w - i, h - j);
          if (e > 5) continue;
          const f = 1 - e / 6; // 1 di tepi -> 0 di dalam
          heights[j * stride + i] += need * f * f;
        }
      }
      // Sengaja TIDAK memanggil limitSlope di sini: ramp f*f sudah kontinu di
      // e=6 (f=0), dan limiter global akan meratakan dasar danau sehingga
      // danau menyusut/hilang.
    }
    const wl = lakeLevel;
    grid.waterLevel = wl;
    lake.level = wl;

    grid.heights = heights;
    // ---------------------------------------------------------------------
    // 7. Baru sekarang tentukan tipe tanah dari heightmap final.
    // ---------------------------------------------------------------------
    let maxRelH = 1;
    for (let k = 0; k < heights.length; k++) {
      const rh = heights[k] - wl;
      if (rh > maxRelH) maxRelH = rh;
    }
    const mountCut = Math.max(22, maxRelH * 0.72);

    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const avg = tileAvgHeight(grid, x, y);
        const rel = avg - wl;
        const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
        // Air hanya di danau (dekat pusat) atau alur sungai, bukan di mana pun
        // yang kebetulan rendah. Model "level air per-cekungan".
        const dLake = Math.hypot(x + 0.5 - lake.cx, y + 0.5 - lake.cy);
        const inRiver = riverBed.has(y * stride + x);
        const nearLake = dLake < bowlR * 1.5;
        let tile = "grass";
        if (avg < wl && (nearLake || inRiver)) {
          tile = avg < wl - 3 ? "deepWater" : "water";
        } else if (edge <= 0) {
          tile = "sand";
        } else if (rel > mountCut && edge > 4 && smoothNoise(x * 0.25, y * 0.25, seed + 31) > 0.34) {
          tile = "mountain";
        } else if (smoothNoise(x * 0.13, y * 0.13, seed + 21) > 0.58 && edge > 3) {
          tile = "forest";
        }
        grid.setTile(x, y, tile);
        grid.setElevation(x, y, Math.min(4, Math.round(rel / 12)));
      }
    }

    // Pasir di tepi perairan (1-2 lapis organik mengikuti landai pantai) supaya garis pantai alami.
    const wetNeighbors = [];
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const tile = grid.getTile(x, y);
        if (tile !== "grass" && tile !== "forest") continue;
        const near1 =
          isWaterTileType(grid.getTile(x + 1, y)) ||
          isWaterTileType(grid.getTile(x - 1, y)) ||
          isWaterTileType(grid.getTile(x, y + 1)) ||
          isWaterTileType(grid.getTile(x, y - 1));
        if (near1) {
          wetNeighbors.push([x, y]);
          continue;
        }
        const rel = tileAvgHeight(grid, x, y) - wl;
        if (rel < 2.1 && smoothNoise(x * 0.22, y * 0.22, seed + 53) > 0.54) {
          const near2 =
            isWaterTileType(grid.getTile(x + 2, y)) ||
            isWaterTileType(grid.getTile(x - 2, y)) ||
            isWaterTileType(grid.getTile(x, y + 2)) ||
            isWaterTileType(grid.getTile(x, y - 2)) ||
            isWaterTileType(grid.getTile(x + 1, y + 1)) ||
            isWaterTileType(grid.getTile(x - 1, y - 1)) ||
            isWaterTileType(grid.getTile(x + 1, y - 1)) ||
            isWaterTileType(grid.getTile(x - 1, y + 1));
          if (near2) wetNeighbors.push([x, y]);
        }
      }
    }
    for (const [x, y] of wetNeighbors) grid.setTile(x, y, "sand");

    // Tepi peta: kalau di sana masih ada cekungan basah, cukup jadikan pasir.
    // JANGAN mengubah tinggi di sini — mengubah satu titik tanpa ikut
    // menghaluskan tetangganya akan membuat dinding/tebing baru.
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
        if (edge > 2) continue;
        if (!isWaterTileType(grid.getTile(x, y))) continue;
        grid.setTile(x, y, "sand");
      }
    }

    grid.version++;
    return grid;
  }

  /** Hitung sebaran tipe ubin yang dihasilkan pada grid. */
  static summarize(grid) {
    const counts = {
      grass: 0,
      forest: 0,
      sand: 0,
      water: 0,
      deepWater: 0,
      mountain: 0,
      other: 0,
    };
    grid.forEachTile((tile) => {
      if (Object.prototype.hasOwnProperty.call(counts, tile)) counts[tile]++;
      else counts.other++;
    });
    return counts;
  }

  /** Alias lama (kompatibilitas pemanggil sebelumnya). */
  static newWorld(grid, opts) {
    return Generator.generate(grid, opts);
  }
}

export const ProceduralTerrainGenerator = Generator;
