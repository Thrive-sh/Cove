// src/main.js
// Bootstrap Cove. JANGAN menuliskan logika game di sini.
// Tugas file ini: bangun dunia, pasang renderer/kamera/input/UI, jalankan loop.

import { config } from "./core/config.js";
import { GameClock } from "./core/clock.js";
import { Grid } from "./world/grid.js";
import { Terrain } from "./world/terrain.js";
import { Generator } from "./world/generator.js";
import { Renderer } from "./render/renderer.js";
import { Camera } from "./render/camera.js";
import { CameraController } from "./input/camera-controller.js";
import { Keyboard } from "./input/keyboard.js";
import { UiController } from "./ui/ui-controller.js";
import { testConnection } from "./lib/firebase.js";

const CITY_NAMES = [
  "Lembah Hijau",
  "Padang Asri",
  "Bukit Tenang",
  "Dataran Embun",
  "Sawah Permai",
  "Tanjung Rumput",
];

let world;
let camera;
let renderer;
let clock;
let ui;
let cameraController;
let keyboard;
let canvas;
let lastFrame = 0;
let accumulator = 0;
let seed = config.seed ?? 20261129;
let running = false;
let started = false;

const viewport = { width: 0, height: 0, dpr: 1 };

/** Bangun dunia baru (dipakai saat start & tombol "Dunia Baru"). */
function createWorld(nextSeed = seed) {
  seed = nextSeed >>> 0;
  world = new Grid(config.gridWidth, config.gridHeight);
  Terrain.init(world);
  Generator.generate(world, { seed });

  const iso = config.iso;
  if (!renderer) {
    renderer = new Renderer(world, {
      tileWidth: iso.tileWidth,
      tileHeight: iso.tileHeight,
      elevationStep: iso.elevationStep,
      edgeThickness: iso.edgeThickness,
    });
    renderer.attach(canvas);
  } else {
    renderer.setWorld(world);
  }

  if (!camera) {
    camera = new Camera(viewport, {
      zoom: config.camera.zoom,
      minZoom: config.camera.minZoom,
      maxZoom: config.camera.maxZoom,
      panMargin: config.camera.panMargin,
      inertia: config.camera.inertia,
    });
  }
  // Viewport harus sudah diketahui sebelum menengahkan kamera, kalau tidak
  // clampToWorld akan memaksa kamera ke x=0 (peta terlihat bergeser).
  camera.setViewport(viewport.width || window.innerWidth, viewport.height || window.innerHeight);
  camera.setWorldBounds(world.width, world.height, iso.tileWidth, iso.tileHeight);
  camera.minZoom = Math.min(config.camera.minZoom, camera.fitZoom(iso.tileWidth));
  camera.centerOnWorld(world.width, world.height);
  camera.setZoom(Math.max(config.camera.zoom, camera.fitZoom(iso.tileWidth)));

  if (ui) {
    ui.resetUiForNewWorld(world, renderer);
  }
  return world;
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  viewport.width = w;
  viewport.height = h;
  const isTouch = typeof navigator !== "undefined" && navigator.maxTouchPoints > 0;
  const maxDpr = isTouch || w * h > 1_100_000
    ? Math.min(config.render.maxPixelRatio || 2, 1.5)
    : Math.min(config.render.maxPixelRatio || 2, 1.75);
  viewport.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  renderer.resize(w, h, viewport.dpr);
  camera.setViewport(w, h);
  camera.minZoom = Math.min(config.camera.minZoom, camera.fitZoom(renderer.tileW));
  camera.clampToWorld(true);
  if (ui) {
    ui.minimap.resize();
  }
}

function frame(now) {
  if (!running) return;
  const frameStart = now;
  const dt = Math.min(0.1, (now - (lastFrame || now)) / 1000);
  lastFrame = now;

  // Simulasi berbasis tick: 10 tick/detik (bukan per frame).
  accumulator += dt;
  const tickDuration = 1 / (config.time.ticksPerSecond || 10);
  let ticks = 0;
  while (accumulator >= tickDuration && ticks < 4) {
    clock.tick();
    accumulator -= tickDuration;
    ticks++;
  }

  cameraController.update(dt);

  renderer.render(camera, {
    hover: ui.hover,
    showGrid: ui.showGrid,
    nightOverlay: clock.nightOverlay(),
    hours: clock.hours,
    time: now / 1000,
  });

  ui.update({
    time: clock.formatTime(),
    phase: clock.phaseLabel(),
    day: clock.day,
    money: config.startMoney ?? 0,
    population: 0,
    hover: ui.hover,
  });

  // Umpan balik performa untuk kualitas adaptif & jeda tipis bila renderer CPU berat.
  const frameMs = performance.now() - frameStart;
  renderer.reportFrame(frameMs);

  if (frameMs > 14) {
    window.setTimeout(() => {
      if (running) requestAnimationFrame(frame);
    }, 6);
  } else {
    requestAnimationFrame(frame);
  }
}

function newWorld() {
  createWorld((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
  ui.hud.setCityName(CITY_NAMES[Math.floor(Math.random() * CITY_NAMES.length)]);
  ui.toast.show("Dunia baru dibuat", 2000);
}

function bindInput() {
  keyboard = new Keyboard();
  cameraController = new CameraController({
    renderer,
    camera,
    target: canvas,
    keyboard,
    handlers: {
      onHover: (tile) => {
        ui.onHover(tile);
      },
      onTap: (tile) => ui.onTap(tile),
    },
  }).attach();

  window.addEventListener("keydown", (e) => {
    switch (e.key) {
      case "g":
      case "G":
        ui.onAction("grid");
        break;
      case "h":
      case "H":
        ui.onAction("help");
        break;
      case "r":
      case "R":
        newWorld();
        break;
      case "+":
      case "=":
        camera.zoomBy(1.2);
        break;
      case "-":
        camera.zoomBy(1 / 1.2);
        break;
      case " ":
        e.preventDefault();
        ui.onAction("pause");
        break;
      case "Escape":
        ui.helpPanel.hide();
        ui.infoPanel.hide();
        break;
      default:
        break;
    }
  });

  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => setTimeout(resize, 120));
}

/** Titik masuk. Dipanggil setelah DOM siap. */
export function init() {
  if (started) return;
  started = true;
  canvas = document.getElementById("canvas");
  if (!canvas) throw new Error("Canvas #canvas tidak ditemukan di index.html");

  clock = new GameClock(config.time);
  createWorld(seed);

  ui = new UiController({
    world,
    camera,
    renderer,
    clock,
    onNewWorld: newWorld,
  });
  ui.mount();
  ui.hud.setCityName(CITY_NAMES[seed % CITY_NAMES.length]);
  ui.toolbar.setSpeed(clock.speed, clock.paused);

  resize();
  bindInput();

  const loading = document.getElementById("loading");
  if (loading) {
    loading.classList.add("is-gone");
    window.setTimeout(() => loading.remove(), 400);
  }

  running = true;
  lastFrame = 0;
  void testConnection();
  requestAnimationFrame(frame);
}

function fatal(error) {
  const loading = document.getElementById("loading");
  const detail = error && error.message ? error.message : String(error);
  if (loading) {
    loading.innerHTML = "";
    const card = document.createElement("div");
    card.className = "loading-card";
    const title = document.createElement("div");
    title.className = "loading-title";
    title.textContent = `${config.brandName || "Cove"} gagal dimuat`;
    const sub = document.createElement("div");
    sub.className = "loading-sub";
    sub.textContent =
      "Modul tidak bisa dijalankan. Pastikan game dibuka lewat server lokal " +
      "(bukan dobel-klik file), lalu muat ulang halaman.";
    const err = document.createElement("div");
    err.className = "loading-error";
    err.textContent = detail;
    card.append(title, sub, err);
    loading.appendChild(card);
  }
  console.error(`${config.brandName || "Cove"}: gagal memuat`, error);
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      try {
        init();
      } catch (e) {
        fatal(e);
      }
    });
  } else {
    try {
      init();
    } catch (e) {
      fatal(e);
    }
  }
  window.addEventListener("error", (e) => {
    if (!running) fatal(e.error || e.message);
  });
}
