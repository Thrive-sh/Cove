// src/world/generator.js
// Generator bentang alam kosong: padang rumput bergelombang, rimbunan pohon,
// danau, dan batu karang. Belum ada jalan, bangunan, atau makhluk.
//
// Semua bentuk diturunkan dari seed, jadi dunia yang sama bisa dibuat ulang
// (penting untuk save/load dan tombol "Dunia Baru" dengan seed).

import { tileNoise, smoothNoise } from "../render/iso.js";

export class Generator {
  /**
   * @param {import("./grid.js").Grid} grid
   * @param {object} opts { seed, mountains }
   */
  static generate(grid, opts = {}) {
    const seed = (opts.seed ?? 1) >>> 0;
    const w = grid.width;
    const h = grid.height;

    // ---------------------------------------------------------------------
    // 1. Bentang: bukit landai (beberapa gundukan) + riak halus.
    //    Ketinggian maksimum 2 supaya tampak seperti padang bergelombang,
    //    bukan pegunungan (sesuai referensi: tanah hijau berombak).
    // ---------------------------------------------------------------------
    const bumps = [];
    const bumpCount = 5;
    for (let i = 0; i < bumpCount; i++) {
      bumps.push({
        x: smoothNoise(i * 3.1, 0.5, seed) * w,
        y: smoothNoise(0.5, i * 3.7, seed + 1) * h,
        r: 6 + smoothNoise(i, i, seed + 2) * 6,
        amp: 1.1 + smoothNoise(i, 9, seed + 3) * 1.0,
      });
    }

    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let height = 0;
        for (const b of bumps) {
          const d2 = (x - b.x) ** 2 + (y - b.y) ** 2;
          height += b.amp * Math.exp(-d2 / (2 * b.r * b.r));
        }
        height += smoothNoise(x * 0.3, y * 0.3, seed + 7) * 0.9;

        let elev = 0;
        if (height > 2.35) elev = 2;
        else if (height > 1.55) elev = 1;

        // Tepi peta diturunkan agar terlihat seperti padang terbuka.
        const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
        if (edge < 3) elev = Math.max(0, elev - 1);

        grid.setElevation(x, y, elev);

        // Kelompok hutan memakai noise halus; sisa padang rumput.
        const forestField = smoothNoise(x * 0.16, y * 0.16, seed + 21);
        const elevBonus = elev * 0.05;
        let tile = forestField + elevBonus > 0.655 ? "forest" : "grass";
        // Tipe "mountain" hanya dipakai kalau opsi rocky aktif (default: padang hijau).
        if (opts.rocky && elev >= 2 && smoothNoise(x * 0.25, y * 0.25, seed + 61) > 0.66) {
          tile = "mountain";
        }
        grid.setTile(x, y, tile);
      }
    }

    // ---------------------------------------------------------------------
    // 2. Danau di sudut (dengan tepi pasir lembut dan air dangkal).
    // ---------------------------------------------------------------------
    const lake = {
      cx: w * 0.16,
      cy: h * 0.16,
      r: Math.min(w, h) * 0.13,
    };
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const dx = (x - lake.cx) / lake.r;
        const dy = (y - lake.cy) / lake.r;
        const wobble = (smoothNoise(x * 0.35, y * 0.35, seed + 41) - 0.5) * 0.5;
        const dist = Math.hypot(dx, dy) + wobble;
        if (dist < 0.62) {
          grid.setTile(x, y, "deepWater");
          grid.setElevation(x, y, 0);
        } else if (dist < 0.92) {
          grid.setTile(x, y, "water");
          grid.setElevation(x, y, 0);
        } else if (dist < 1.12) {
          grid.setTile(x, y, "sand");
          grid.setElevation(x, y, 0);
        }
      }
    }

    // ---------------------------------------------------------------------
    // 3. Sungai kecil: mengalir dari danau ke tepi peta dengan lengkung halus.
    // ---------------------------------------------------------------------
    if (opts.river !== false) {
      let ry = Math.round(lake.cy) + 2;
      let rx = lake.cx;
      while (ry < h + 2) {
        const wx = Math.round(rx + Math.sin(ry * 0.22) * 1.6);
        for (let dx = -1; dx <= 1; dx++) {
          const tx = wx + dx;
          if (grid.inBounds(tx, ry) && grid.getTile(tx, ry) !== "deepWater") {
            grid.setTile(tx, ry, "water");
            grid.setElevation(tx, ry, 0);
          }
        }
        ry++;
        rx += (smoothNoise(ry * 0.3, 2.2, seed + 51) - 0.5) * 0.5;
      }
    }

    // ---------------------------------------------------------------------
    // 4. Garis pantai: tanah yang bersebelahan dengan air menjadi pasir.
    // ---------------------------------------------------------------------
    const isWater = (t) => t === "water" || t === "deepWater";
    const sandList = [];
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const t = grid.getTile(x, y);
        if (isWater(t) || t === "sand") continue;
        let nearWater = false;
        for (let ox = -1; ox <= 1 && !nearWater; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            if (isWater(grid.getTile(x + ox, y + oy))) {
              nearWater = true;
              break;
            }
          }
        }
        if (nearWater) sandList.push([x, y]);
      }
    }
    for (const [x, y] of sandList) {
      grid.setTile(x, y, "sand");
      if (grid.getElevation(x, y) > 0) grid.setElevation(x, y, 0);
    }

    grid.version++;
    return grid;
  }

  /** Alias lama (kompatibilitas pemanggil sebelumnya). */
  static newWorld(grid, opts) {
    return Generator.generate(grid, opts);
  }
}
