// src/render/terrain-cache.js
// Render tiap ubin tanah ke canvas kecil, lalu dipakai ulang lewat cache.
//
// Kenapa cache:
//   - Satu ubin bisa dipecah jadi puluhan segitiga kecil agar permukaan
//     terlihat melengkung & mulus. Kalau digambar tiap frame, itu terlalu
//     mahal; dengan cache, biaya itu dibayar SEKALI per ubin.
//   - Saat menggambar frame, cukup drawImage() per ubin (sangat murah),
//     cocok untuk HP RAM 4GB.
//
// Warna titik dihitung dari heightmap + rata-rata tipe tanah di sekitarnya,
// sehingga rumput -> pasir -> air menyatu tanpa batas kotak.

import { tileToScreen, tileNoise } from "./iso.js";
import { buildColorField, cornerColorHex, waterCornerHex } from "./terrain-paint.js";
import { paintGroundDetail, paintCliffDetail, paintWaterDetail } from "./terrain-detail.js";

const MAX_TILES = 3000; // batas jumlah entri (jaring pengaman kedua)
// Anggaran memori cache (byte piksel kanvas). HP RAM 4GB tidak boleh memakai
// ratusan MB hanya untuk cache medan, jadi eviction berbasis byte, bukan
// hanya jumlah ubin.
const BUDGET_BYTES = 176 * 1024 * 1024;
// Supersampling mengikuti zoom: saat jauh, detail subpiksel tidak terlihat,
// jadi RES 1 sudah cukup dan memori turun 4x.
const RES_NEAR = 2;
const RES_FAR = 1;
// Subdivisi adaptif: makin dekat kamera, makin halus. Saat zoom jauh faset
// tidak terlihat, jadi tidak perlu membayar mahal.
const SUBDIV_NEAR = 12; // 12 pita x 3 kolom = 72 segitiga/ubin (zoom dekat)
const SUBDIV_FAR = 7;  // 7 pita x 4 kolom = 56 segitiga/ubin (zoom jauh)
const OVERLAP = 1.06; // sedikit lebih besar agar tidak ada celah antar ubin

export class TerrainCache {
  constructor(world, tileW = 64, tileH = 32) {
    this.world = world;
    this.tileW = tileW;
    this.tileH = tileH;
    this.cache = new Map();
    this.frameId = 0;
    this.version = -1;
    this.field = null;
    this.padTop = this.computePad();
    this.subdiv = SUBDIV_FAR;
    this.res = RES_FAR;
    this.bytes = 0; // total byte piksel yang sedang di-cache
    this.padTopMax = 24;
    this.padBottomMax = 40;
  }

  /**
   * Padding atas cadangan. Nilai sebenarnya dihitung PER UBIN (lihat build),
   * karena hanya butuh setinggi ubin itu sendiri, bukan setinggi gunung
   * tertinggi di peta. Dulu memakai maxHeight seluruh peta sehingga tiap
   * kanvas ubin setinggi ~544 px (272 KB) dan cache bisa mencapai ratusan MB.
   */
  computePad() {
    return 24;
  }

  setWorld(world) {
    this.world = world;
    this.clear();
    this.version = -1;
    this.field = null;
    this.padTop = this.computePad();
  }

  begin() {
    if (this.version !== this.world.version) {
      this.clear();
      this.field = buildColorField(this.world);
      this.version = this.world.version;
      this.padTop = this.computePad();
    }
    this.frameId++;
  }

  /**
   * Buang entri sampai jumlah & byte kembali di bawah anggaran.
   *
   * Aturan penting: JANGAN membuang ubin yang dipakai pada frame ini.
   * Dulu eviction berbasis "paling lama dipakai" + anggaran byte yang
   * selalu mentok membuat ubin layar terbuang lalu dibangun ulang tiap
   * frame -> game tersendat parah. Sekarang:
   *   1. ubin yang dipakai frame ini tidak pernah dibuang;
   *   2. kandidat dibuang dari yang paling jauh dari kamera lebih dulu,
   *      sehingga yang tersisa adalah area layar.
   */
  end(cameraX = null, cameraY = null) {
    if (this.cache.size <= MAX_TILES && this.bytes <= BUDGET_BYTES) return;
    const items = [...this.cache.entries()];
    items.sort((a, b) => {
      const ea = a[1];
      const eb = b[1];
      const freshA = ea.used === this.frameId ? 1 : 0;
      const freshB = eb.used === this.frameId ? 1 : 0;
      if (freshA !== freshB) return freshA - freshB; // yang tidak dipakai dibuang dulu
      if (cameraX != null && cameraY != null) {
        const da = Math.abs(ea.tx - cameraX) + Math.abs(ea.ty - cameraY);
        const db = Math.abs(eb.tx - cameraX) + Math.abs(eb.ty - cameraY);
        return db - da; // terjauh dibuang dulu
      }
      return ea.used - eb.used;
    });
    for (const [key, entry] of items) {
      if (this.cache.size <= MAX_TILES && this.bytes <= BUDGET_BYTES) break;
      this.cache.delete(key);
      this.bytes -= entry.bytes || 0;
    }
  }

  /** Subdivisi sesuai zoom saat ini (dipakai sebagai bagian kunci cache). */
  subdivFor(zoom = 1) {
    return zoom >= 0.85 ? SUBDIV_NEAR : SUBDIV_FAR;
  }

  resFor(zoom = 1) {
    return zoom >= 1.0 ? RES_NEAR : RES_FAR;
  }

  /** Beri tahu cache zoom kamera; cache dibuang bila tingkat detail berubah. */
  setZoom(zoom) {
    const n = this.subdivFor(zoom);
    const res = this.resFor(zoom);
    if (this.subdiv !== n || this.res !== res) {
      this.subdiv = n;
      this.res = res;
      this.clear();
    }
  }

  clear() {
    this.cache.clear();
    this.bytes = 0;
    this._map = null;
  }

  /**
   * Thumbnail seluruh peta (dipakai saat zoom-out penuh).
   *
   * Kenapa perlu: pada zoom jauh, luas pandang menutupi seluruh 96x96 ubin.
   * Menggambar 9216 kanvas ubin per frame adalah penyebab utama game berat.
   * Dengan thumbnail, seluruh peta menjadi SATU drawImage, dan dibangun
   * sekali per versi dunia.
   *
   * Yang disimpan bukan cuma kanvas, tapi juga transformasi supaya renderer
   * bisa menaruhnya tepat di atas posisi ubin yang sama:
   *   seperti tileToScreen  ->  x = (i - j) * TW/2, y = (i + j) * TH/2 - tinggi
   * Kita menggambar thumbnail dengan rumus yang sama, hanya TW/TH diperkecil.
   */
  mapImage() {
    if (this._map) return this._map;
    if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
    const world = this.world;
    const w = world.width;
    const h = world.height;

    // Ukuran ubin thumbnail: 2x lebih besar dari ukuran tampilan tipikal agar
    // tetap tajam saat diperbesar sedikit. Dinding tebing dibuat 1 px lebih
    // rendah supaya tidak ada celah putih di antara ubin pada lereng.
    const TW = 32;  // lebar penuh ubin di thumbnail
    const TH = 16;  // tinggi penuh ubin di thumbnail
    const maxTop = Math.max(0, world.maxHeight() - world.waterLevel);
    // Skala tinggi: agar relief tidak mendominasi thumbnail.
    const hScale = Math.min(1, (TH * 1.6) / Math.max(1, maxTop));

    const padTop = 2;
    const canvasW = Math.ceil(((w + h) * TW) / 2) + TW;
    const canvasH = Math.ceil(((w + h) * TH) / 2) + padTop + TH * 2 + 2;

    const canvas = document.createElement("canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    const g = canvas.getContext("2d");

    // Origin thumbnail = posisi ubin (0,0), sejajar dengan tileToScreen(0,0).
    const offX = (h * TW) / 2;
    const offY = padTop;

    // Gambar per TITIK SUDUT (bukan per ubin) dengan gradasi: warna dihitung
    // di tiap sudut lalu diinterpolasi, sehingga tidak terlihat sebagai
    // kumpulan belah ketupat.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const type = world.getTile(x, y);
        if (!type) continue;

        // Empat tinggi sudut (relatif air) + skala.
        const h00 = world.cornerHeight(x, y) - world.waterLevel;
        const h10 = world.cornerHeight(x + 1, y) - world.waterLevel;
        const h01 = world.cornerHeight(x, y + 1) - world.waterLevel;
        const h11 = world.cornerHeight(x + 1, y + 1) - world.waterLevel;

        // Posisi 4 sudut belah ketupat di thumbnail.
        const cX = offX + (x - y) * (TW / 2);
        const cY = offY + (x + y) * (TH / 2);
        const top = [cX, cY - h00 * hScale];
        const right = [cX + TW / 2, cY + TH / 2 - h10 * hScale];
        const bottom = [cX, cY + TH - h11 * hScale];
        const left = [cX - TW / 2, cY + TH / 2 - h01 * hScale];

        const light = slopeLightAt(world, x, y);
        const col = shadeFor(type, x, y, light);
        // Gradasi diagonal: sudut atas lebih terang, bawah lebih gelap.
        const g2 = g.createLinearGradient(cX, cY - 6, cX, cY + TH + 6);
        g2.addColorStop(0, lighten(col, 1.06));
        g2.addColorStop(0.5, col);
        g2.addColorStop(1, lighten(col, 0.9));

        g.fillStyle = g2;
        g.strokeStyle = col;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(top[0], top[1] - 0.5);
        g.lineTo(right[0] + 0.5, right[1]);
        g.lineTo(bottom[0], bottom[1] + 0.5);
        g.lineTo(left[0] - 0.5, left[1]);
        g.closePath();
        g.fill();

        // Dinding pengisi: menutup celah vertikal ke ubin di depan yang lebih
        // rendah (kalau tidak, muncul titik-titik putih di lereng).
        const lowY = Math.max(right[1], bottom[1], left[1]);
        if (lowY > cY + TH / 2) {
          g.fillStyle = lighten(col, 0.82);
          g.fillRect(cX - TW / 2, cY + TH / 2, TW, lowY - (cY + TH / 2) + 1);
        }
      }
    }

    // Simpan pemetaan: thumbnail -> koordinat dunia, dalam satuan "tile space".
    this._map = {
      canvas,
      // 1 px thumbnail setara dengan (this.tileW / TW) px dunia.
      scale: this.tileW / TW,
      // Posisi ubin (0,0) di dalam kanvas thumbnail.
      offX,
      offY,
      hScale,
    };
    return this._map;
  }

  get(x, y) {
    const key = x + "," + y;
    let entry = this.cache.get(key);
    if (!entry) {
      entry = this.build(x, y);
      this.cache.set(key, entry);
      this.bytes += entry.bytes || 0;
    }
    entry.used = this.frameId;
    return entry;
  }

  // -------------------------------------------------------------------------

  build(x, y) {
    const world = this.world;
    const field = this.field || (this.field = buildColorField(world));
    const t = this.tileW;
    const th = this.tileH;
    const RES = this.res || RES_FAR;

    const h00 = world.cornerHeight(x, y) - world.waterLevel;
    const h10 = world.cornerHeight(x + 1, y) - world.waterLevel;
    const h01 = world.cornerHeight(x, y + 1) - world.waterLevel;
    const h11 = world.cornerHeight(x + 1, y + 1) - world.waterLevel;
    const avg = (h00 + h10 + h01 + h11) * 0.25;

    // Padding hanya perlu menampung relief ubin ini sendiri:
    //   atas  = tinggi tertinggi ubin (puncak yang menjulang ke atas)
    //   bawah = seberapa dalam tebing bisa turun ke tetangga
    // Ditambah sedikit ruang untuk tebal tebing + detail.
    const maxLocal = Math.max(h00, h10, h01, h11, 0);
    const nbMin = Math.min(
      world.cornerHeight(x + 1, y) - world.waterLevel,
      world.cornerHeight(x, y + 1) - world.waterLevel,
      world.cornerHeight(x + 1, y + 1) - world.waterLevel,
      world.cornerHeight(x + 2, y + 1) - world.waterLevel,
      world.cornerHeight(x + 1, y + 2) - world.waterLevel,
    );
    // JANGAN dibatasi: kalau dipotong, ubin yang lebih tinggi dari batas akan
    // kehilangan puncaknya dan menyisakan lubang putih (latar) di peta.
    const padTop = Math.ceil(maxLocal + 6);
    // Penggambar tebing memakai TINGGI TITIK SUDUT (h10/h01), bukan rata-rata
    // ubin. Jadi padding bawah harus dari titik sudut tertinggi di sisi
    // timur/selatan dikurangi tetangga terendah, bukan dari `avg`.
    const cornerMax = Math.max(h00, h10, h01, h11, 0);
    const padBottom = Math.ceil(Math.max(cornerMax - nbMin, 0) + 10);

    const w = t;
    const h = padTop + th + padBottom;

    // Kanvas digambar pada ukuran TILE UTUH (bukan piksel layar), sehingga
    // saat digambar 1:1 hasilnya tajam dan bebas celah antar ubin. Dulu
    // kanvas diperbesar OVERLAP 1.06 lalu diperkecil lagi -> gambar jadi
    // buram dan biaya rasterisasi naik.
    this.overlapXf = 1;

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * RES);
    canvas.height = Math.round(h * RES);
    const g = canvas.getContext("2d");
    g.scale(RES, RES);

    const cx = t / 2;
    const cy = padTop;
    const hw = t / 2;
    const hh = th / 2;

    // Titik tengah (untuk skala overlap) di sekitar pusat belah ketupat.
    const midU = cx;
    const midV = cy + hh;

    // --- Tebing: dinding vertikal di sisi yang lebih tinggi dari tetangganya.
    // Tanpa ini, tanah tinggi & air rendah akan menyisakan celah kosong
    // (terlihat seperti "pagar putih" dari latar langit).
    const nbEast = world.cornerHeight(x + 1, y) - world.waterLevel;
    const nbSouth = world.cornerHeight(x, y + 1) - world.waterLevel;
    const nbEastSouth = world.cornerHeight(x + 1, y + 1) - world.waterLevel;
    const eastTop = { x: cx, y: cy + th - h11 };
    const eastMid = { x: cx + hw, y: cy + hh - h10 };
    const eastDrop = Math.max(0, h10 - Math.min(nbEast, nbEastSouth));
    // Tebing hanya masuk akal di bibir air (danau/tepi peta). Di tengah
    // daratan, beda tinggi antar ubin cukup digambar sebagai lereng miring;
    // kalau dipaksa jadi tebing, lereng curam memunculkan ratusan "sisik"
    // cokelat kecil di tengah bukit.
    const eastClippedWater = lowSideIsWater(world, x, y, "east");
    const southClippedWater = lowSideIsWater(world, x, y, "south");
    if (eastClippedWater && drawCliff(g, eastTop, eastMid, h10, Math.min(nbEast, nbEastSouth), "#7a6847")) {
      paintCliffDetail(
        g,
        [
          [eastTop.x, eastTop.y],
          [eastMid.x, eastMid.y],
          [eastMid.x, eastMid.y + eastDrop],
          [eastTop.x, eastTop.y + eastDrop],
        ],
        x,
        y,
        0,
      );
    }

    const southTop = { x: cx - hw, y: cy + hh - h01 };
    const southMid = { x: cx, y: cy + th - h11 };
    const southDrop = Math.max(0, h01 - Math.min(nbSouth, nbEastSouth));
    if (southClippedWater && drawCliff(g, southTop, southMid, h01, Math.min(nbSouth, nbEastSouth), "#675537")) {
      paintCliffDetail(
        g,
        [
          [southTop.x, southTop.y],
          [southMid.x, southMid.y],
          [southMid.x, southMid.y + southDrop],
          [southTop.x, southTop.y + southDrop],
        ],
        x,
        y,
        1,
      );
    }

    // Cahaya di titik sudut dihitung dari beda pusat tetangga, sehingga
    // nilainya KONTINU antar ubin (tiap sudut dipakai bersama 4 ubin).
    // Dulu cahaya dihitung dari gradien dalam ubin saja -> blok seukuran ubin.
    const cornerLight = (ci, cj) => {
      const hl = world.cornerHeight(Math.max(0, ci - 1), cj) - world.waterLevel;
      const hr = world.cornerHeight(Math.min(world.width, ci + 1), cj) - world.waterLevel;
      const hu = world.cornerHeight(ci, Math.max(0, cj - 1)) - world.waterLevel;
      const hd = world.cornerHeight(ci, Math.min(world.height, cj + 1)) - world.waterLevel;
      const du = (hr - hl) * 0.5;
      const dv = (hd - hu) * 0.5;
      const k = 0.30;
      const nx = -du * k;
      const ny = -dv * k;
      const len = Math.hypot(nx, ny, 1) || 1;
      const sx = -0.55, sy = -0.55, sz = 0.62;
      const slen = Math.hypot(sx, sy, sz);
      const dot = (nx * sx + ny * sy + sz) / (len * slen);
      return 0.62 + Math.max(0, Math.min(1, dot)) * 0.52;
    };
    const l00 = cornerLight(x, y);
    const l10 = cornerLight(x + 1, y);
    const l01 = cornerLight(x, y + 1);
    const l11 = cornerLight(x + 1, y + 1);

    // Warna 4 sudut (sudah memperhitungkan pencahayaan lereng).
    const c00 = cornerColorHex(field, x, y, 1);
    const c10 = cornerColorHex(field, x + 1, y, 1);
    const c01 = cornerColorHex(field, x, y + 1, 1);
    const c11 = cornerColorHex(field, x + 1, y + 1, 1);
    const rgb00 = hexRgb(c00);
    const rgb10 = hexRgb(c10);
    const rgb01 = hexRgb(c01);
    const rgb11 = hexRgb(c11);

    // Warna air di 4 titik sudut (gradasi antar ubin tetap mulus).
    const waterRgb = [
      hexRgb(waterCornerHex(field, x, y)),
      hexRgb(waterCornerHex(field, x + 1, y)),
      hexRgb(waterCornerHex(field, x, y + 1)),
      hexRgb(waterCornerHex(field, x + 1, y + 1)),
    ];

    // Tessellation BERGARIS (bukan grid 2D): ubin dipecah menjadi n pita
    // sepanjang arah u, tiap pita terdiri dari 2 segitiga. Jumlah segitiga
    // turun ~n kali dibanding grid n x n, sementara gradasi tinggi tetap
    // mulus karena tiap pita punya tinggi sendiri di kedua ujungnya.
    const n = this.subdiv || SUBDIV_FAR;

    // Tinggi permukaan di titik (u,v).
    const hgtAt = (u, v) => h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
    const project = (u, v) => {
      const px = cx + (u - v) * hw;
      const py = cy + (u + v) * hh - hgtAt(u, v);
      return expand(px, py, midU, midV);
    };
    const mixLand = (u, v) => [
      (rgb00[0] * (1 - u) * (1 - v) + rgb10[0] * u * (1 - v) + rgb01[0] * (1 - u) * v + rgb11[0] * u * v),
      (rgb00[1] * (1 - u) * (1 - v) + rgb10[1] * u * (1 - v) + rgb01[1] * (1 - u) * v + rgb11[1] * u * v),
      (rgb00[2] * (1 - u) * (1 - v) + rgb10[2] * u * (1 - v) + rgb01[2] * (1 - u) * v + rgb11[2] * u * v),
    ];
    const mixWater = (u, v) => [
      (waterRgb[0][0] * (1 - u) * (1 - v) + waterRgb[1][0] * u * (1 - v) + waterRgb[2][0] * (1 - u) * v + waterRgb[3][0] * u * v),
      (waterRgb[0][1] * (1 - u) * (1 - v) + waterRgb[1][1] * u * (1 - v) + waterRgb[2][1] * (1 - u) * v + waterRgb[3][1] * u * v),
      (waterRgb[0][2] * (1 - u) * (1 - v) + waterRgb[1][2] * u * (1 - v) + waterRgb[2][2] * (1 - u) * v + waterRgb[3][2] * u * v),
    ];

    // Air ditentukan oleh TINGGI SUB-SEL terhadap garis air, bukan oleh status
    // ubin. Ini yang membuat garis pantai mengikuti kontur (organik) dan
    // tidak lagi berundak mengikuti batas ubin.
    const tileType = world.getTile(x, y) || "grass";
    const isWaterTile = tileType === "water" || tileType === "deepWater";

    // Ubin ini dianggap "pantai" bila ada ubin air di sekitarnya (8 arah).
    // Hanya ubin pantai yang boleh menampilkan sub-sel air; ubin darat jauh
    // tetap 100% darat sehingga tidak ada bercak biru di tengah hutan.
    let nearWater = isWaterTile;
    if (!nearWater) {
      outer: for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const t = world.getTile(x + di, y + dj);
          if (t === "water" || t === "deepWater") { nearWater = true; break outer; }
        }
      }
    }

    // Garis pantai = kontur tinggi murni. Pita transisi sempit (BAND) yang
    // dipusatkan di garis air, dipakai sama untuk ubin air maupun ubin pantai.
    // Dengan begitu bentuk danau mengikuti medan, bukan batas ubin.
    const BAND = 0.12;
    const wetMix = (u, v) => {
      if (!nearWater) return 0;
      const h = hgtAt(u, v);
      return Math.min(1, Math.max(0, 0.5 - h / (BAND * 2)));
    };

    const colorAt = (u, v) => {
      const t = wetMix(u, v);
      const L = mixLand(u, v);
      if (t <= 0) return L;
      const W = mixWater(u, v);
      return [L[0] + (W[0] - L[0]) * t, L[1] + (W[1] - L[1]) * t, L[2] + (W[2] - L[2]) * t];
    };

    // Faktor cahaya lereng dari gradien tinggi nyata di (u,v). Ini yang
    // membuat bukit terlihat timbul, bukan sekadar bidang datar berwarna.
    const lightAt = (u, v) =>
      (l00 * (1 - u) * (1 - v) + l10 * u * (1 - v) + l01 * (1 - u) * v + l11 * u * v);
    const shadeRgb = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

    // ---- Sel pita: 1 fill per sel, warna rata-rata sel -------------------
    // Cahaya sudah kontinu antar ubin, jadi sisa perbedaan antar sel kecil dan
    // tidak lagi terbaca sebagai faset.
    // Ubin pantai memakai sel lebih rapat supaya kontur garis air halus dan
    // tidak terlihat berundak. Ubin lain cukup memakai sel biasa (murah).
    const rows = nearWater ? n * 2 : n;
    const uSteps = nearWater ? 12 : 6;
    for (let row = 0; row < rows; row++) {
      const v0 = row / rows;
      const v1 = (row + 1) / rows;
      for (let col = 0; col < uSteps; col++) {
        const u0 = col / uSteps;
        const u1 = (col + 1) / uSteps;
        const ca = shadeRgb(colorAt(u0, v0), lightAt(u0, v0));
        const cb = shadeRgb(colorAt(u1, v0), lightAt(u1, v0));
        const cc = shadeRgb(colorAt(u0, v1), lightAt(u0, v1));
        const cd = shadeRgb(colorAt(u1, v1), lightAt(u1, v1));
        const avg = avgRgb(ca, cb, cc, cd);
        fillPoly(g, [project(u0, v0), project(u1, v0), project(u1, v1), project(u0, v1)], avg);
      }
    }

    if (avg < 0.01) {
      paintWaterDetail(g, { x, y, cx, cy, hw, hh });
    }

    const kind = (world.getTile(x, y) || "grass");
    paintGroundDetail(g, {
      x,
      y,
      cx,
      cy,
      hw,
      hh,
      kind,
      heights: (u, v) =>
        h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v,
    });

    // Catat padding terbesar yang pernah dipakai: renderer memakainya untuk
    // culling vertikal (perkiraan aman, sedikit berlebih tidak masalah).
    if (padTop > (this.padTopMax || 0)) this.padTopMax = padTop;
    if (padBottom > (this.padBottomMax || 0)) this.padBottomMax = padBottom;

    const bytes = canvas.width * canvas.height * 4;
    return { canvas, ox: cx, oy: cy, w, h, used: this.frameId, bytes, tx: x, ty: y };
  }
}

/**
 * Gambar satu dinding tebing di tepi ubin.
 * `edge` adalah titik sudut, `dropFrom` tinggi permukaan di situ, dan
 * `dropTo` tinggi tetangga (bisa negatif untuk dasar air).
 */
/** Apakah tetangga di sisi itu berisi air (danau) atau di luar peta. */
function lowSideIsWater(world, x, y, side) {
  const probes = side === "east"
    ? [[x + 1, y], [x + 2, y], [x + 1, y + 1], [x + 2, y + 1], [x + 1, y - 1], [x + 2, y - 1]]
    : [[x, y + 1], [x, y + 2], [x + 1, y + 1], [x + 1, y + 2], [x - 1, y + 1], [x - 1, y + 2]];
  for (const [px, py] of probes) {
    if (px < 0 || py < 0 || px >= world.width || py >= world.height) return true; // tepi peta
    const t = world.getTile(px, py);
    if (t === "water" || t === "deepWater") return true;
  }
  return false;
}

function drawCliff(g, from, edge, dropFrom, dropTo, cliffColor) {
  const drop = dropFrom - dropTo;
  // Ambang harus cukup tinggi: lereng biasa punya beda 1-3 px antar titik
  // sudut, dan kalau ambangnya 0.45 px, lereng curam memunculkan ratusan
  // "tebing" mini yang terbaca sebagai sisik cokelat di tengah bukit.
  if (drop <= 2.2) return false;
  g.beginPath();
  g.moveTo(from.x, from.y);
  g.lineTo(edge.x, edge.y);
  g.lineTo(edge.x, edge.y + drop);
  g.lineTo(from.x, from.y + drop);
  g.closePath();
  g.fillStyle = cliffColor;
  g.fill();
  return true;
}

function expand(px, py, cx, cy) {
  return [cx + (px - cx) * OVERLAP, cy + (py - cy) * OVERLAP];
}

/** Cahaya dari kemiringan lokal (dh/du, dh/dv). */
function slopeLight(dhdu, dhdv) {
  // Vektor normal permukaan dari turunan bilinear. Skala gradien diperkecil
  // (0.16) karena kemiringan antar titik sudut hanya beberapa piksel, tapi
  // pengaruhnya harus terasa supaya bukit terbaca.
  const nx = -dhdu * 0.16;
  const ny = -dhdv * 0.16;
  const nz = 1;
  const len = Math.hypot(nx, ny, nz) || 1;
  // Matahari dari kiri-atas (x negatif, y negatif, z positif).
  const sx = -0.55;
  const sy = -0.55;
  const sz = 0.62;
  const slen = Math.hypot(sx, sy, sz);
  const dot = (nx * sx + ny * sy + nz * sz) / (len * slen);
  const clamped = Math.max(0, Math.min(1, dot));
  // 0.62 (lereng jauh dari matahari) .. 1.13 (lereng menghadap matahari).
  return 0.62 + clamped * 0.51;
}

/** Warna dasar ubin untuk thumbnail (murah & stabil) + pencahayaan lereng. */
function shadeFor(type, x, y, light = 1) {
  const n = tileNoise(x, y, 61);
  let base;
  switch (type) {
    case "deepWater": base = [26, 62, 86]; break;
    case "water": base = [43, 105, 128]; break;
    case "sand": base = n > 0.5 ? [199, 181, 125] : [192, 173, 115]; break;
    case "forest": base = n > 0.5 ? [76, 117, 48] : [69, 107, 43]; break;
    case "mountain": base = n > 0.5 ? [140, 142, 132] : [131, 133, 123]; break;
    default: base = n > 0.5 ? [121, 160, 71] : [113, 152, 63];
  }
  const r = Math.min(255, Math.round(base[0] * light));
  const g = Math.min(255, Math.round(base[1] * light));
  const b = Math.min(255, Math.round(base[2] * light));
  return `rgb(${r},${g},${b})`;
}

/** Warna rgb(...) diperterang/digelapkan dengan faktor k. */
function lighten(rgbStr, k) {
  const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(rgbStr);
  if (!m) return rgbStr;
  const r = Math.min(255, Math.round(+m[1] * k));
  const g = Math.min(255, Math.round(+m[2] * k));
  const b = Math.min(255, Math.round(+m[3] * k));
  return `rgb(${r},${g},${b})`;
}

/** Faktor cahaya lereng dari beda tinggi titik sudut (sama arah dengan 3D). */
function slopeLightAt(world, x, y) {
  const wl = world.waterLevel;
  const hl = world.cornerHeight(Math.max(0, x - 1), y) - wl;
  const hr = world.cornerHeight(Math.min(world.width, x + 2), y) - wl;
  const hu = world.cornerHeight(x, Math.max(0, y - 1)) - wl;
  const hd = world.cornerHeight(x, Math.min(world.height, y + 2)) - wl;
  const du = (hr - hl) * 0.5;
  const dv = (hd - hu) * 0.5;
  const k = 0.30;
  const nx = -du * k;
  const ny = -dv * k;
  const len = Math.hypot(nx, ny, 1) || 1;
  const dot = (nx * -0.55 + ny * -0.55 + 0.62) / (len * Math.hypot(0.55, 0.55, 0.62));
  return 0.66 + Math.max(0, Math.min(1, dot)) * 0.48;
}

function avgRgb(...list) {
  let r = 0, g = 0, b = 0;
  for (const c of list) { r += c[0]; g += c[1]; b += c[2]; }
  return [r / list.length, g / list.length, b / list.length];
}

function fillPoly(g, pts, c) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]);
  g.closePath();
  g.fillStyle = `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
  g.fill();
}

function fillFlat(g, a, b, c, ca, cb, cc) {
  const r = (ca[0] + cb[0] + cc[0]) / 3;
  const gg = (ca[1] + cb[1] + cc[1]) / 3;
  const bb = (ca[2] + cb[2] + cc[2]) / 3;
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0], b[1]);
  g.lineTo(c[0], c[1]);
  g.closePath();
  g.fillStyle = `rgb(${Math.round(r)},${Math.round(gg)},${Math.round(bb)})`;
  g.fill();
}

function hexRgb(hex) {
  const v = parseInt(hex.replace("#", ""), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

// (dipakai untuk uji/kompatibilitas)
export { tileToScreen };
