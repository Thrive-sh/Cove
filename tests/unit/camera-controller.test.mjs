// tests/unit/camera-controller.test.mjs
// Tes unit pengontrol kamera: geser (pan) sentuh/mouse, cubit (pinch-to-zoom),
// ketuk vs seret, dan transisi multi-jari pada peta isometrik.

import { test } from "node:test";
import assert from "node:assert/strict";

import { Camera } from "../../src/render/camera.js";
import { CameraController } from "../../src/input/camera-controller.js";

function makeMockCanvas(width = 1000, height = 700) {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    dispatch(type, ev = {}) {
      const event = {
        target: this,
        preventDefault() {},
        ...ev,
      };
      for (const fn of [...(listeners.get(type) || [])]) {
        fn(event);
      }
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width, height };
    },
    setPointerCapture() {},
    releasePointerCapture() {},
  };
}

function setupController(opts = {}) {
  const width = opts.width ?? 1000;
  const height = opts.height ?? 700;
  const canvas = makeMockCanvas(width, height);
  const camera = new Camera({ width, height }, { zoom: 1, minZoom: 0.45, maxZoom: 3.2 });
  camera.setViewport(width, height);
  camera.setWorldBounds(48, 48, 64, 32);
  camera.centerOnWorld(48, 48);

  const taps = [];
  const hovers = [];
  const renderer = {
    pickTile(cam, sx, sy) {
      const w = cam.screenToWorld(sx, sy);
      return { tx: Math.round(w.x), ty: Math.round(w.y) };
    },
  };

  const controller = new CameraController({
    camera,
    renderer,
    target: canvas,
    handlers: {
      onTap: (t) => taps.push(t),
      onHover: (h) => hovers.push(h),
    },
  }).attach();

  return { canvas, camera, controller, taps, hovers };
}

test("CameraController: geser satu jari memindahkan kamera berlawanan arah seret", () => {
  const { canvas, camera } = setupController();
  const startX = camera.x;
  const startY = camera.y;

  canvas.dispatch("pointerdown", { pointerId: 1, pointerType: "touch", offsetX: 300, offsetY: 300, timeStamp: 10 });
  canvas.dispatch("pointermove", { pointerId: 1, pointerType: "touch", offsetX: 420, offsetY: 360, timeStamp: 26 });
  canvas.dispatch("pointerup", { pointerId: 1, pointerType: "touch", offsetX: 420, offsetY: 360, timeStamp: 40 });

  assert.ok(Math.abs(camera.x - (startX - 120)) < 1e-6);
  assert.ok(Math.abs(camera.y - (startY - 60)) < 1e-6);
});

test("CameraController: cubit dua jari (pinch-to-zoom) memperbesar/memperkecil dan menjaga titik tengah tertambat", () => {
  const { canvas, camera, taps } = setupController();
  const midX = 620;
  const midY = 290;
  const anchoredWorldBefore = camera.screenToWorld(midX, midY);

  // Dua jari menyentuh layar berjarak 100px di sekitar (620, 290)
  canvas.dispatch("pointerdown", { pointerId: 1, pointerType: "touch", offsetX: midX - 50, offsetY: midY, timeStamp: 10 });
  canvas.dispatch("pointerdown", { pointerId: 2, pointerType: "touch", offsetX: midX + 50, offsetY: midY, timeStamp: 12 });

  // Lebarkan jarak jari menjadi 200px (zoom 2x) dengan titik tengah tetap
  canvas.dispatch("pointermove", { pointerId: 1, pointerType: "touch", offsetX: midX - 100, offsetY: midY, timeStamp: 28 });
  canvas.dispatch("pointermove", { pointerId: 2, pointerType: "touch", offsetX: midX + 100, offsetY: midY, timeStamp: 30 });

  assert.ok(camera.zoom > 1.8 && camera.zoom < 2.2, `zoom mendekati 2x (got ${camera.zoom})`);
  const anchoredWorldAfter = camera.screenToWorld(midX, midY);
  assert.ok(Math.abs(anchoredWorldAfter.x - anchoredWorldBefore.x) < 1e-5, "titik X di bawah cubitan tetap sama");
  assert.ok(Math.abs(anchoredWorldAfter.y - anchoredWorldBefore.y) < 1e-5, "titik Y di bawah cubitan tetap sama");

  // Lepas satu lalu dua jari -> tidak dianggap tap
  canvas.dispatch("pointerup", { pointerId: 2, pointerType: "touch", offsetX: midX + 100, offsetY: midY, timeStamp: 45 });
  canvas.dispatch("pointerup", { pointerId: 1, pointerType: "touch", offsetX: midX - 100, offsetY: midY, timeStamp: 48 });
  assert.equal(taps.length, 0, "pinch tidak memicu tap");
});

test("CameraController: cubit melewati batas maxZoom langsung responsif saat dibalikkan", () => {
  const { canvas, camera } = setupController();

  canvas.dispatch("pointerdown", { pointerId: 1, pointerType: "touch", offsetX: 450, offsetY: 350, timeStamp: 10 });
  canvas.dispatch("pointerdown", { pointerId: 2, pointerType: "touch", offsetX: 550, offsetY: 350, timeStamp: 12 });

  // Lebarkan sangat jauh melewati maxZoom (3.2)
  canvas.dispatch("pointermove", { pointerId: 1, pointerType: "touch", offsetX: 250, offsetY: 350, timeStamp: 28 });
  canvas.dispatch("pointermove", { pointerId: 2, pointerType: "touch", offsetX: 750, offsetY: 350, timeStamp: 30 });
  assert.equal(camera.zoom, 3.2);

  // Langsung rapatkan sedikit -> zoom harus langsung turun dari 3.2 tanpa zona mati
  canvas.dispatch("pointermove", { pointerId: 1, pointerType: "touch", offsetX: 300, offsetY: 350, timeStamp: 46 });
  canvas.dispatch("pointermove", { pointerId: 2, pointerType: "touch", offsetX: 700, offsetY: 350, timeStamp: 48 });
  assert.ok(camera.zoom < 3.2, `zoom langsung turun saat cubitan dibalik (got ${camera.zoom})`);
});

test("CameraController: mengangkat satu jari saat pinch beralih mulus ke pan tanpa lompat", () => {
  const { canvas, camera } = setupController();

  canvas.dispatch("pointerdown", { pointerId: 1, pointerType: "touch", offsetX: 400, offsetY: 300, timeStamp: 10 });
  canvas.dispatch("pointerdown", { pointerId: 2, pointerType: "touch", offsetX: 500, offsetY: 300, timeStamp: 12 });
  canvas.dispatch("pointermove", { pointerId: 2, pointerType: "touch", offsetX: 600, offsetY: 300, timeStamp: 28 });

  // Angkat jari 2, lanjutkan geser pakai jari 1
  canvas.dispatch("pointerup", { pointerId: 2, pointerType: "touch", offsetX: 600, offsetY: 300, timeStamp: 40 });
  const xAfterLift = camera.x;
  const yAfterLift = camera.y;
  const zoomAfterLift = camera.zoom;

  canvas.dispatch("pointermove", { pointerId: 1, pointerType: "touch", offsetX: 440, offsetY: 320, timeStamp: 56 });
  assert.ok(Math.abs(camera.x - (xAfterLift - 40 / zoomAfterLift)) < 1e-5);
  assert.ok(Math.abs(camera.y - (yAfterLift - 20 / zoomAfterLift)) < 1e-5);
});

test("CameraController: ketuk pendek (< 8px) memicu onTap dan inersia hanya aktif jika bergerak cepat", () => {
  const { canvas, camera, taps, controller } = setupController();

  // Ketuk singkat
  canvas.dispatch("pointerdown", { pointerId: 1, pointerType: "touch", offsetX: 500, offsetY: 350, timeStamp: 10 });
  canvas.dispatch("pointermove", { pointerId: 1, pointerType: "touch", offsetX: 503, offsetY: 352, timeStamp: 20 });
  canvas.dispatch("pointerup", { pointerId: 1, pointerType: "touch", offsetX: 503, offsetY: 352, timeStamp: 30 });
  assert.equal(taps.length, 1);

  // Geser cepat lalu berhenti diam selama 200ms sebelum melepas -> tidak meluncur liar
  canvas.dispatch("pointerdown", { pointerId: 2, pointerType: "touch", offsetX: 500, offsetY: 350, timeStamp: 100 });
  canvas.dispatch("pointermove", { pointerId: 2, pointerType: "touch", offsetX: 650, offsetY: 350, timeStamp: 116 });
  canvas.dispatch("pointerup", { pointerId: 2, pointerType: "touch", offsetX: 650, offsetY: 350, timeStamp: 320 });
  const xAtRelease = camera.x;
  controller.update(1 / 60);
  assert.equal(camera.x, xAtRelease, "berhenti diam sebelum melepas tidak memicu fling");
});
