// tests/unit/terrain-surface.test.mjs
// Tes unit untuk medan kontinu tanpa garis kotak, medan angin, atmosfer
// 24 jam, dan penempatan properti alam.

import { test } from "node:test";
import assert from "node:assert/strict";

import { Grid } from "../../src/world/grid.js";
import { Generator } from "../../src/world/generator.js";
import {
  getTerrainSurface,
  rasterizeTerrainRect,
  fastNoise2,
} from "../../src/render/terrain-surface.js";
import { windAt, gustFrontAt, windDirAt, treeSwayAt, grassSwayAt } from "../../src/render/wind.js";
import { skyPaletteAt, daylightAt, goldenHourAt } from "../../src/render/atmosphere.js";
import { getWorldProps } from "../../src/render/props.js";
import { TerrainCache } from "../../src/render/terrain-cache.js";
import { Camera } from "../../src/render/camera.js";

test("terrain-surface: permukaan kontinu & ekstraksi garis pantai valid", () => {
  const g = Generator.generate(new Grid(36, 36), { seed: 20261129 });
  const surf = getTerrainSurface(g, 64, 32, 30);

  assert.equal(surf.w, 36);
  assert.equal(surf.h, 36);
  assert.ok(surf.shorePoints.length > 10, "titik kontur pantai ditemukan");
  assert.ok(surf.waterSamples.length > 10, "sampel permukaan air ditemukan");

  // Pastikan bukit & punggung gunung juga terbentang alami di peta 64x64
  const big = Generator.generate(new Grid(64, 64), { seed: 20261129 });
  let mountains = 0;
  for (let y = 0; y < big.height; y++) {
    for (let x = 0; x < big.width; x++) {
      if (big.getTile(x, y) === "mountain") mountains++;
    }
  }
  assert.ok(mountains > 5, "peta memiliki punggung bukit berbatu alami");

  // Tinggi bikubik di titik dalam peta harus berhingga dan halus
  const h1 = surf.rawHeightAt(18.25, 18.25);
  const h2 = surf.rawHeightAt(18.26, 18.25);
  assert.ok(Number.isFinite(h1) && Number.isFinite(h2));
  assert.ok(Math.abs(h2 - h1) < 1.0, "interpolasi tinggi kontinu tanpa lompatan");
});

test("terrain-surface: rasterizer menghasilkan piksel mulus & tanpa sambungan antar potongan", () => {
  const g = Generator.generate(new Grid(32, 32), { seed: 42 });
  const surf = getTerrainSurface(g, 64, 32, 30);

  // Rasterisasi dua potongan bersebelahan persis di batas wx = 0
  const size = 64;
  const wy0 = 420;
  const left = new Uint8ClampedArray(size * size * 4);
  const right = new Uint8ClampedArray(size * size * 4);
  rasterizeTerrainRect(surf, left, size, size, -size, wy0, 1);
  rasterizeTerrainRect(surf, right, size, size, 0, wy0, 1);

  let opaqueCount = 0;
  let maxJump = 0;
  for (let y = 0; y < size; y++) {
    const li = (y * size + (size - 1)) * 4;
    const ri = (y * size + 0) * 4;
    if (left[li + 3] === 255 && right[ri + 3] === 255) {
      opaqueCount++;
      const dr = Math.abs(left[li] - right[ri]);
      const dg = Math.abs(left[li + 1] - right[ri + 1]);
      const db = Math.abs(left[li + 2] - right[ri + 2]);
      maxJump = Math.max(maxJump, dr, dg, db);
    }
  }

  assert.ok(opaqueCount > 20, "potongan memuat piksel medan padat");
  assert.ok(maxJump < 36, `sambungan antar potongan mulus (lonjakan maks ${maxJump})`);
});

test("terrain-surface: fastNoise2 deterministik dalam rentang 0..1", () => {
  const a = fastNoise2(12.34, 56.78);
  const b = fastNoise2(12.34, 56.78);
  assert.equal(a, b);
  assert.ok(a >= 0 && a <= 1);
});

test("wind: medan angin, gelombang hembusan, & arah lokal konsisten", () => {
  const w0 = windAt(10, 10, 0);
  const w1 = windAt(10, 10, 1.5);
  assert.notEqual(w0, w1, "angin bergerak seiring waktu");
  assert.ok(Math.abs(treeSwayAt(10, 10, 0.5)) < 0.25, "goyangan pohon wajar");
  assert.ok(Number.isFinite(grassSwayAt(10, 10, 2.0)));

  const gf = gustFrontAt(14, 22, 1.2);
  assert.ok(gf >= 0 && gf <= 1, "intensitas gelombang hembusan dalam rentang 0..1");

  const dir = windDirAt(14, 22, 1.2);
  const mag = Math.hypot(dir.x, dir.y);
  assert.ok(Math.abs(mag - 1) < 1e-6, "vektor arah angin tetap ternormalisasi");
});

test("atmosphere: siklus langit 24 jam, siang/malam, & jam emas konsisten", () => {
  assert.equal(daylightAt(12), 1, "siang penuh di jam 12");
  assert.equal(daylightAt(1), 0, "malam penuh di jam 1");
  assert.ok(goldenHourAt(6.4) > 0.8, "jam emas saat fajar");
  assert.ok(goldenHourAt(17.7) > 0.8, "jam emas saat senja");
  assert.equal(goldenHourAt(12), 0, "bukan jam emas saat tengah hari");

  const palNoon = skyPaletteAt(12);
  const palNight = skyPaletteAt(23);
  assert.equal(palNoon.length, 4);
  assert.ok(palNoon[0][2] > palNight[0][2], "langit siang lebih cerah daripada malam");
});

test("props: terurut kedalaman isometrik & tidak berdiri di tengah danau", () => {
  const g = Generator.generate(new Grid(36, 36), { seed: 20261129 });
  const surf = getTerrainSurface(g, 64, 32, 30);
  const props = getWorldProps(g, surf, 64, 32);

  assert.ok(props.length > 20, "ada properti pepohonan/semak di dunia");
  for (let i = 1; i < props.length; i++) {
    const prev = props[i - 1].fx + props[i - 1].fy;
    const cur = props[i].fx + props[i].fy;
    assert.ok(cur >= prev - 1e-9, "properti terurut dari belakang ke depan");
  }
  for (const item of props) {
    const wm = surf.sampleField(surf.waterMask, item.fx, item.fy);
    if (wm > 0.25) {
      assert.ok(item.groundH > 0.5, "properti tidak tenggelam di dalam air");
    }
  }
});

test("terrain-cache & camera: tunda build potongan saat bergerak & overview ter-crop di zoom 3.2x", () => {
  const prevDoc = globalThis.document;
  const draws = [];
  globalThis.document = {
    createElement() {
      return {
        width: 1,
        height: 1,
        getContext() {
          return {
            createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
            putImageData() {},
          };
        },
      };
    },
  };

  try {
    const g = Generator.generate(new Grid(32, 32), { seed: 42 });
    const cache = new TerrainCache(g, 64, 32, 30);
    cache.begin();

    const cam = new Camera({ width: 1280, height: 720 }, { zoom: 3.2 });
    cam.setWorldBounds(32, 32, 64, 32);
    cam.centerOnWorld(32, 32);
    cam.pan(24, 12);
    assert.equal(cam.isMoving(), true, "kamera terdeteksi sedang bergerak sesudah pan");

    const mockCtx = {
      imageSmoothingEnabled: true,
      drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
        draws.push({ img, sx, sy, sw, sh, dx, dy, dw, dh });
      },
    };

    const halfW = 640 / 3.2;
    const halfH = 360 / 3.2;
    // Saat allowBuild = false (kamera bergerak), 0 potongan baru boleh dibangun
    cache.drawVisible(mockCtx, cam.x - halfW, cam.y - halfH, cam.x + halfW, cam.y + halfH, 3.2, 6, false);
    assert.equal(cache.chunks.size, 0, "tidak membangun potongan baru selama geser/zoom");
    assert.equal(draws.length, 1, "menggambar overview ter-crop sebagai pratinjau instan");
    assert.ok(draws[0].dw <= halfW * 2 + 24, `lebar blit overview ter-crop (${draws[0].dw.toFixed(1)})`);
    assert.ok(draws[0].dh <= halfH * 2 + 24, `tinggi blit overview ter-crop (${draws[0].dh.toFixed(1)})`);

    // Saat kamera diam (allowBuild = true), bangun maksimal 1 potongan per frame
    cache.drawVisible(mockCtx, cam.x - halfW, cam.y - halfH, cam.x + halfW, cam.y + halfH, 3.2, 6, true);
    assert.equal(cache.chunks.size, 1, "hanya membangun 1 potongan per frame tenang");
  } finally {
    globalThis.document = prevDoc;
  }
});

