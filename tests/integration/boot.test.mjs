// tests/integration/boot.test.mjs
// Tes integrasi "nyala": memastikan seluruh rantai modul bisa dimuat dan
// UI terpasang, tanpa browser sungguhan.
//
// Memakai DOM tiruan mini (bukan dependensi npm) cukup untuk kebutuhan
// modul UI: querySelector/createElement/classList/addEventListener.
// Canvas diganti tiruan supaya Path2D & gradient tidak perlu backend grafis.

import { test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------- DOM shim
class ClassList {
  constructor() {
    this.set = new Set();
  }
  add(...c) {
    c.forEach((x) => this.set.add(x));
  }
  remove(...c) {
    c.forEach((x) => this.set.delete(x));
  }
  toggle(c, force) {
    const on = force === undefined ? !this.set.has(c) : Boolean(force);
    if (on) this.set.add(c);
    else this.set.delete(c);
    return on;
  }
  contains(c) {
    return this.set.has(c);
  }
}

class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.classList = new ClassList();
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this._text = "";
    this._html = "";
    this._listeners = new Map();
  }
  get className() {
    return [...this.classList.set].join(" ");
  }
  set className(v) {
    this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean));
  }
  get id() {
    return this.attributes.id || "";
  }
  set id(v) {
    this.attributes.id = v;
  }
  set innerHTML(v) {
    this._html = String(v);
    this.children = [];
  }
  get innerHTML() {
    return this._html;
  }
  set textContent(v) {
    this._text = String(v);
  }
  get textContent() {
    return this._text;
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  append(...kids) {
    kids.forEach((k) => this.appendChild(k));
  }
  remove() {
    if (this.parentNode) {
      const i = this.parentNode.children.indexOf(this);
      if (i !== -1) this.parentNode.children.splice(i, 1);
    }
  }
  setAttribute(k, v) {
    this.attributes[k] = v;
  }
  getAttribute(k) {
    return this.attributes[k];
  }
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(fn);
  }
  removeEventListener() {}
  dispatch(type, event = {}) {
    const ev = { target: this, preventDefault() {}, ...event };
    for (const fn of this._listeners.get(type) || []) fn(ev);
  }
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  getContext() {
    return makeCtx();
  }
  getBoundingClientRect() {
    return { x: 0, y: 0, left: 0, top: 0, width: 1280, height: 720 };
  }
  setPointerCapture() {}
}

function makeCtx() {
  const noop = () => {};
  return {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }),
    setTransform: noop,
    save: noop,
    restore: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    closePath: noop,
    quadraticCurveTo: noop,
    ellipse: noop,
    arc: noop,
    clip: noop,
    lineCap: "butt",
    setLineDash: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    clearRect: noop,
    strokeRect: noop,
    rect: noop,
    drawImage: noop,
    translate: noop,
    scale: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
  };
}

function installDom() {
  const body = new El("body");
  const doc = {
    body,
    readyState: "complete",
    createElement: (tag) => new El(tag),
    getElementById: () => null,
    querySelector: () => null,
    addEventListener: () => {},
    documentElement: new El("html"),
    head: new El("head"),
  };
  globalThis.document = doc;
  globalThis.window = {
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    addEventListener: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
  };
  globalThis.Path2D = class Path2D {
    moveTo() {}
    lineTo() {}
    closePath() {}
    ellipse() {}
    arc() {}
    quadraticCurveTo() {}
  };
  globalThis.requestAnimationFrame = () => 0;
  globalThis.performance = { now: () => 0 };
  return doc;
}

test("rantai modul inti bisa diimpor tanpa error", async () => {
  const mods = [
    "../../src/core/config.js",
    "../../src/core/clock.js",
    "../../src/core/utils.js",
    "../../src/world/grid.js",
    "../../src/world/terrain.js",
    "../../src/world/generator.js",
    "../../src/render/iso.js",
    "../../src/render/tileset.js",
    "../../src/render/camera.js",
  ];
  for (const m of mods) {
    const mod = await import(m);
    assert.ok(mod && Object.keys(mod).length > 0, m + " punya ekspor");
  }
});

test("konfigurasi terbaca dengan nilai yang dipakai game", async () => {
  const { config } = await import("../../src/core/config.js");
  assert.equal(typeof config.gridWidth, "number");
  assert.ok(config.iso.tileWidth > 0);
  assert.ok(config.time.ticksPerSecond > 0);
  assert.ok(Array.isArray(config.simSpeed));
});

test("dunia ter-generate dengan ukuran sesuai konfigurasi", async () => {
  const { config } = await import("../../src/core/config.js");
  const { Grid } = await import("../../src/world/grid.js");
  const { Generator } = await import("../../src/world/generator.js");
  const g = new Grid(config.gridWidth, config.gridHeight);
  Generator.generate(g, { seed: config.seed });
  assert.equal(g.width, config.gridWidth);
  assert.equal(g.height, config.gridHeight);
  let filled = 0;
  g.forEachTile((t) => {
    if (t) filled++;
  });
  assert.equal(filled, config.gridWidth * config.gridHeight);
});

test("renderer bisa digambar ke canvas tiruan (tanpa browser)", async () => {
  installDom();
  const { Grid } = await import("../../src/world/grid.js");
  const { Generator } = await import("../../src/world/generator.js");
  const { Renderer } = await import("../../src/render/renderer.js");
  const { Camera } = await import("../../src/render/camera.js");

  const world = new Grid(24, 24);
  Generator.generate(world, { seed: 7 });
  const canvas = new El("canvas");
  const renderer = new Renderer(world, { tileWidth: 64, tileHeight: 32 });
  renderer.attach(canvas);
  renderer.resize(1280, 720, 2);
  assert.equal(canvas.width, 2560, "canvas diskalakan dengan DPR");

  const cam = new Camera({ width: 1280, height: 720 }, { zoom: 1 });
  cam.setViewport(1280, 720);
  cam.setWorldBounds(24, 24, 64, 32);
  cam.centerOnWorld(24, 24);

  assert.doesNotThrow(() => {
    renderer.render(cam, { hover: { tx: 5, ty: 5 }, showGrid: true });
  });

  const tile = renderer.pickTile(cam, 640, 360);
  assert.ok(tile && Number.isInteger(tile.tx) && Number.isInteger(tile.ty));
});

test("preset UI dasar bisa dipasang ke DOM tiruan", async () => {
  const doc = installDom();
  const { injectStyles, STYLE_ID } = await import("../../src/ui/styles.js");
  injectStyles(doc);
  const style = doc.head.children.find((c) => c.id === STYLE_ID);
  assert.ok(style, "CSS disuntik ke <head>");
  assert.ok(style.textContent.length > 1000, "CSS tidak kosong");

  const { HUD } = await import("../../src/ui/hud.js");
  const hud = new HUD(doc.body);
  const el = hud.mount();
  assert.equal(el.tagName, "HEADER");
  assert.ok(el.classList.contains("hud-top"));
});

test("landscape guard muncul saat portrait dan sembunyi saat landscape", async () => {
  const doc = installDom();
  const { LandscapeGuard } = await import("../../src/ui/landscape-guard.js");
  const guard = new LandscapeGuard(doc.body);
  const el = guard.mount();
  assert.equal(el.classList.contains("is-hidden"), true, "tersembunyi di landscape 1280x720");

  globalThis.window.innerWidth = 390;
  globalThis.window.innerHeight = 844;
  guard.sync();
  assert.equal(el.classList.contains("is-hidden"), false, "muncul saat portrait 390x844");

  globalThis.window.innerWidth = 844;
  globalThis.window.innerHeight = 390;
  guard.sync();
  assert.equal(el.classList.contains("is-hidden"), true, "otomatis hilang saat diputar ke landscape");
});
