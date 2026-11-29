// src/ui/ui-controller.js
// Menyatukan semua potongan antarmuka: HUD, toolbar, minimap, panel info,
// panel bantuan, toast. Modul ini yang menerjemahkan aksi tombol menjadi
// perintah ke kamera / dunia, sehingga main.js tetap tipis.

import { HUD } from "./hud.js";
import { Toolbar } from "./toolbar.js";
import { Minimap } from "../render/minimap.js";
import { InfoPanel } from "./panels/info.js";
import { HelpPanel } from "./panels/help.js";
import { Toast } from "./toast.js";
import { injectStyles } from "./styles.js";
import {
  LandscapeGuard,
  enterLandscapeFullscreen,
  exitFullscreen,
} from "./landscape-guard.js";

export class UiController {
  /**
   * @param {object} deps {
   *   world, camera, renderer, clock, onNewWorld(seed)
   * }
   */
  constructor(deps) {
    this.deps = deps;
    this.root = null;
    this.hud = null;
    this.toolbar = null;
    this.minimap = null;
    this.infoPanel = null;
    this.helpPanel = null;
    this.toast = null;
    this.landscapeGuard = null;

    this.showGrid = false;
    this.showMinimap = true;
    this.mode = "pan"; // "pan" | "info"
    this.taps = 0;
  }

  mount() {
    injectStyles();

    // Wadah UI supaya canvas tetap bersih dan lapisan UI mudah diatur.
    const root = document.createElement("div");
    root.className = "ecobox-ui";
    document.body.appendChild(root);
    this.root = root;

    this.hud = new HUD(root);
    this.hud.mount();

    this.toolbar = new Toolbar((action) => this.onAction(action));
    this.toolbar.mount(root);
    this.toolbar.setActiveTool("pan");
    this.toolbar.setToggle("grid", this.showGrid);

    this.minimap = new Minimap(this.deps.world, { visible: true });
    this.minimap.mount(root);
    this.toolbar.setToggle("minimap", true);

    this.infoPanel = new InfoPanel(root);
    this.infoPanel.mount();

    this.helpPanel = new HelpPanel(root);
    this.toast = new Toast(root);
    this.landscapeGuard = new LandscapeGuard(root, {
      onToast: (msg, ms) => this.toast.show(msg, ms),
    });
    this.landscapeGuard.mount();

    // Klik peta kecil = pindah kamera ke area itu.
    this.minimap.canvas.addEventListener("click", (e) => {
      const { tx, ty } = this.minimap.tileAt(e.clientX, e.clientY);
      this.deps.camera.centerOnTile(tx, ty);
    });

    return this;
  }

  // -------------------------------------------------------------------------
  // Aksi tombol
  // -------------------------------------------------------------------------

  onAction(action, btn) {
    const { camera, clock, renderer } = this.deps;

    switch (action) {
      case "pause": {
        const paused = clock.togglePause();
        this.toolbar.setSpeed(clock.speed, paused);
        this.toast.show(paused ? "Simulasi dijeda" : "Simulasi dilanjutkan", 1400);
        break;
      }
      case "speed": {
        const order = [1, 2, 4];
        const next = order[(order.indexOf(clock.speed) + 1) % order.length];
        clock.setSpeed(next);
        this.toolbar.setSpeed(clock.speed, clock.paused);
        this.toast.show("Kecepatan waktu " + clock.speed + "x", 1400);
        break;
      }
      case "sun": {
        // Putar siklus suasana alam: Pagi -> Siang -> Sore -> Malam
        const h = clock.hours;
        if (h < 10) clock.hours = 12.5;
        else if (h < 15.5) clock.hours = 17.5;
        else if (h < 19) clock.hours = 21.5;
        else clock.hours = 6.75;
        this.toast.show("Suasana: " + clock.phaseLabel(), 1400);
        break;
      }
      case "grid": {
        this.showGrid = !this.showGrid;
        this.toolbar.setToggle("grid", this.showGrid);
        this.toast.show(this.showGrid ? "Kisi isometrik ditampilkan" : "Kisi disembunyikan", 1400);
        break;
      }
      case "minimap": {
        this.showMinimap = !this.showMinimap;
        this.minimap.setVisible(this.showMinimap);
        this.toolbar.setToggle("minimap", this.showMinimap);
        break;
      }
      case "fullscreen": {
        if (typeof document !== "undefined" && document.fullscreenElement) {
          exitFullscreen().then(() => {
            this.toolbar.setToggle("fullscreen", false);
          });
        } else {
          enterLandscapeFullscreen().then((res) => {
            this.toolbar.setToggle("fullscreen", res.fullscreenOk);
            this.toast.show(
              res.orientationLocked
                ? "Layar penuh landscape aktif"
                : res.fullscreenOk
                  ? "Layar penuh aktif"
                  : "Layar penuh tidak didukung browser ini",
              1600,
            );
          });
        }
        break;
      }
      case "zoom-in":
        camera.zoomBy(1.22);
        break;
      case "zoom-out":
        camera.zoomBy(1 / 1.22);
        break;
      case "home":
        camera.centerOnWorld(this.deps.world.width, this.deps.world.height);
        this.toast.show("Kembali ke tengah peta", 1400);
        break;
      case "new-world":
        this.deps.onNewWorld?.();
        break;
      case "help":
        this.helpPanel.toggle();
        break;
      case "pan":
      case "info": {
        this.mode = action;
        this.toolbar.setActiveTool(action);
        if (action === "info") this.toast.show("Ketuk ubin mana pun untuk melihat infonya", 1900);
        break;
      }
      default:
        break;
    }
    void btn;
    void renderer;
  }

  // -------------------------------------------------------------------------
  // Kejadian dari input
  // -------------------------------------------------------------------------

  onTap(tile) {
    // Mengetuk ubin selalu menampilkan info — tidak perlu ganti alat dulu.
    const world = this.deps.world;
    this.infoPanel.show({
      tx: tile.tx,
      ty: tile.ty,
      tile: world.getTile(tile.tx, tile.ty),
      elevation: world.getElevation(tile.tx, tile.ty),
    });
  }

  onHover(tile) {
    this.hover = tile;
  }

  tapCount() {
    this.taps++;
    return this.taps;
  }

  // -------------------------------------------------------------------------
  // Per-frame
  // -------------------------------------------------------------------------

  update(state) {
    this.hud.update({
      time: state.time,
      phase: state.phase,
      day: state.day,
      money: state.money,
      population: state.population,
    });
    if (state.hover) this.minimap.draw(this.deps.camera, { hoverTile: state.hover });
    else this.minimap.draw(this.deps.camera, {});
  }

  resetUiForNewWorld(world, renderer) {
    this.deps.world = world;
    this.minimap.world = world;
    this.minimap.cacheVersion = -1;
    this.minimap.buildCache();
    this.infoPanel.hide();
    void renderer;
  }
}
