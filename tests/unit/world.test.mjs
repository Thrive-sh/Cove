// tests/unit/world.test.mjs
// Tes unit dasar dunia & proyeksi isometrik.
//
// Jalankan: node tests/run.mjs
// Tidak butuh dependensi apa pun (memakai node:test bawaan Node 20+).

import { test } from "node:test";
import assert from "node:assert/strict";

import { Grid } from "../../src/world/grid.js";
import { Generator } from "../../src/world/generator.js";
import { Terrain } from "../../src/world/terrain.js";
import { tileToScreen, screenToTile, tileNoise } from "../../src/render/iso.js";
import { Camera } from "../../src/render/camera.js";
import { GameClock } from "../../src/core/clock.js";

test("grid: ukuran, inBounds, dan setTile", () => {
  const g = new Grid(12, 8);
  assert.equal(g.width, 12);
  assert.equal(g.height, 8);
  assert.equal(g.getTile(0, 0), "grass");
  assert.equal(g.getTile(-1, 0), null);
  assert.equal(g.getTile(12, 0), null);
  assert.equal(g.inBounds(11, 7), true);
  assert.equal(g.inBounds(12, 7), false);

  const v = g.version;
  g.setTile(3, 4, "water");
  assert.equal(g.getTile(3, 4), "water");
  assert.ok(g.version > v, "version naik saat tile berubah");
});

test("grid: isPassable menolak air & gunung", () => {
  const g = new Grid(4, 4);
  g.setTile(1, 1, "water");
  g.setTile(2, 2, "mountain");
  assert.equal(g.isPassable(0, 0), true);
  assert.equal(g.isPassable(1, 1), false);
  assert.equal(g.isPassable(2, 2), false);
});

test("iso: proyeksi bolak-balik konsisten", () => {
  const tw = 64;
  const th = 32;
  for (const [tx, ty] of [[0, 0], [1, 0], [0, 1], [7, 3], [23, 41]]) {
    const p = tileToScreen(tx, ty, tw, th);
    const back = screenToTile(p.x, p.y, tw, th);
    assert.ok(Math.abs(back.tx - tx) < 1e-9, "tx kembali sama");
    assert.ok(Math.abs(back.ty - ty) < 1e-9, "ty kembali sama");
  }
});

test("iso: tileNoise deterministik & dalam rentang 0..1", () => {
  for (const [x, y] of [[0, 0], [5, 9], [48, 48]]) {
    const a = tileNoise(x, y, 7);
    const b = tileNoise(x, y, 7);
    assert.equal(a, b);
    assert.ok(a >= 0 && a < 1);
  }
});

test("generator: seed sama menghasilkan dunia identik", () => {
  const a = Generator.generate(new Grid(24, 24), { seed: 123 });
  const b = Generator.generate(new Grid(24, 24), { seed: 123 });
  const c = Generator.generate(new Grid(24, 24), { seed: 124 });
  let same = true;
  let diff = false;
  for (let x = 0; x < 24; x++) {
    for (let y = 0; y < 24; y++) {
      if (a.getTile(x, y) !== b.getTile(x, y)) same = false;
      if (a.getTile(x, y) !== c.getTile(x, y)) diff = true;
    }
  }
  assert.equal(same, true, "seed sama -> peta sama");
  assert.equal(diff, true, "seed beda -> peta beda");
});

test("generator: selalu ada rumput & ada air (danau)", () => {
  const g = Generator.generate(new Grid(48, 48), { seed: 20261129 });
  let grass = 0;
  let water = 0;
  let sand = 0;
  g.forEachTile((tile) => {
    if (tile === "grass") grass++;
    if (tile === "water" || tile === "deepWater") water++;
    if (tile === "sand") sand++;
  });
  assert.ok(grass > 100, "rumput ada");
  assert.ok(water > 20, "danau/sungai ada");
  assert.ok(sand > 10, "garis pantai ada");
});

test("generator: heightmap mulus, tepi kering, danau tergenang", () => {
  const g = Generator.generate(new Grid(32, 32), { seed: 5 });
  const wl = g.waterLevel;

  // Heightmap 33x33 titik sudut dan nilainya masuk akal.
  assert.equal(g.heights.length, 33 * 33, "ukuran heightmap");
  let maxH = 0;
  for (let k = 0; k < g.heights.length; k++) {
    assert.ok(Number.isFinite(g.heights[k]), "tinggi berhingga");
    maxH = Math.max(maxH, g.heights[k]);
  }
  assert.ok(maxH > wl, "ada bukit di atas garis air");
  assert.ok(wl > 0, "garis air positif");

  // Tepi peta tidak boleh punya UBIN AIR. (Tinggi sudut di tepi boleh sedikit
  // di bawah garis air danau — itu tidak terlihat basah karena model air
  // berbasis cekungan, bukan garis air global.)
  const edgeTiles = [];
  for (let i = 0; i < 32; i++) {
    edgeTiles.push([i, 0], [i, 31], [0, i], [31, i]);
  }
  const wetEdges = edgeTiles.filter(([x, y]) => {
    const t = g.getTile(x, y);
    return t === "water" || t === "deepWater";
  });
  assert.equal(wetEdges.length, 0, `tidak ada ubin air di tepi (${wetEdges.length})`);

  // Model air: cekungan (danau/sungai) punya level sendiri. Ubin bertipe air
  // wajib berada di bawah garis air; sebaliknya tidak wajib (tanah rendah di
  // luar cekungan tetap kering). Jadi yang diuji satu arah saja.
  let mismatch = 0;
  let water = 0;
  for (let x = 0; x < 32; x++) {
    for (let y = 0; y < 32; y++) {
      const avg =
        (g.cornerHeight(x, y) +
          g.cornerHeight(x + 1, y) +
          g.cornerHeight(x, y + 1) +
          g.cornerHeight(x + 1, y + 1)) /
        4;
      const type = g.getTile(x, y);
      const wet = type === "water" || type === "deepWater";
      if (wet) {
        water++;
        if (avg >= wl) mismatch++;
      }
    }
  }
  assert.ok(water > 10, "danau/sungai ada");
  assert.equal(mismatch, 0, "ubin air selalu di bawah garis air");

  // Kemiringan antar titik sudut tidak boleh ekstrem (medan mengalir, bukan
  // tebing kotak).
  let maxSlope = 0;
  for (let j = 0; j <= 32; j++) {
    for (let i = 0; i < 32; i++) {
      maxSlope = Math.max(maxSlope, Math.abs(g.cornerHeight(i, j) - g.cornerHeight(i + 1, j)));
      maxSlope = Math.max(maxSlope, Math.abs(g.cornerHeight(i, j) - g.cornerHeight(i, j + 1)));
    }
  }
  assert.ok(maxSlope < 14, `kemiringan wajar (${maxSlope.toFixed(1)})`);
});

test("terrain: daftar passable konsisten dengan tipe", () => {
  assert.ok(Terrain.passable.includes("grass"));
  assert.ok(!Terrain.passable.includes("water"));
  assert.ok(Terrain.types.water === "water");
});

test("kamera: zoom dibatasi min/max dan clampToWorld menjaga layar", () => {
  const cam = new Camera({ width: 800, height: 600 }, { zoom: 1, minZoom: 0.5, maxZoom: 3 });
  cam.setViewport(800, 600);
  cam.setWorldBounds(48, 48, 64, 32);
  cam.zoomBy(100);
  assert.equal(cam.zoom, 3);
  cam.zoomBy(0.0001);
  assert.equal(cam.zoom, 0.5);

  cam.centerOnTile(24, 24);
  const before = { x: cam.x, y: cam.y };
  cam.pan(99999, 99999);
  assert.ok(Math.abs(cam.x - before.x) < 5000, "pan tidak melayang jauh");
});

test("kamera: screenToWorld <-> worldToScreen simetris", () => {
  const cam = new Camera({ width: 1000, height: 700 }, { zoom: 1.4 });
  cam.setViewport(1000, 700);
  cam.x = 320;
  cam.y = -120;
  const s = cam.worldToScreen(200, 150);
  const w = cam.screenToWorld(s.x, s.y);
  assert.ok(Math.abs(w.x - 200) < 1e-6);
  assert.ok(Math.abs(w.y - 150) < 1e-6);
});

test("clock: waktu maju per tick dan berganti hari", () => {
  const clock = new GameClock({ startHour: 23.5, minutesPerTick: 30 });
  clock.tick();
  assert.equal(clock.hours >= 0 && clock.hours < 24, true);
  clock.tick();
  assert.equal(clock.day, 2, "lewat tengah malam -> hari berikutnya");
});

test("clock: jeda menghentikan waktu", () => {
  const clock = new GameClock({ startHour: 8, minutesPerTick: 10 });
  clock.togglePause();
  const h = clock.hours;
  clock.tick();
  assert.equal(clock.hours, h);
});

test("clock: fase hari berbahasa Indonesia", () => {
  const clock = new GameClock({ startHour: 6 });
  assert.equal(clock.phaseLabel(), "Pagi");
  clock.hours = 12;
  assert.equal(clock.phaseLabel(), "Siang");
  clock.hours = 17;
  assert.equal(clock.phaseLabel(), "Sore");
  clock.hours = 22;
  assert.equal(clock.phaseLabel(), "Malam");
  assert.ok(clock.nightOverlay().startsWith("rgba"));
});
