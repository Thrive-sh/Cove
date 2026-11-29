// src/ui/styles.js
// Gaya visual antarmuka (CSS) disuntikkan dari modul, bukan ditulis di
// index.html — index.html tetap hanya entry point.
//
// Tema: panel krem-hijau ala game simulasi kota klasik, dengan bar atas
// transparan dan bilah alat bawah berbentuk kapsul.

export const STYLE_ID = "ecobox-ui-styles";

export const UI_CSS = `
:root {
  --ui-ink: #253022;
  --ui-ink-soft: #4a5a42;
  --ui-cream: #f4efdc;
  --ui-cream-2: #e8e0c6;
  --ui-edge: #b9ad8b;
  --ui-green: #6f8f3f;
  --ui-green-dark: #4d6b2a;
  --ui-panel-shadow: 0 10px 30px rgba(20, 30, 12, 0.35);
  --ui-radius: 14px;
}

.ecobox-ui, .ecobox-ui * { box-sizing: border-box; }

/* ------------------------------------------------------------------ HUD */
.hud-top {
  position: fixed;
  top: 0; left: 0; right: 0;
  min-height: 60px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  z-index: 20;
  pointer-events: none;
  font-family: "Trebuchet MS", "Segoe UI", system-ui, sans-serif;
  color: var(--ui-ink);
}
.hud-top > * { pointer-events: auto; }

.hud-left { display: flex; align-items: center; gap: 10px; min-height: 40px; }

.hud-clock {
  display: flex; align-items: center; gap: 8px;
  background: linear-gradient(180deg, rgba(250,247,232,0.96), rgba(233,225,200,0.94));
  border: 1px solid var(--ui-edge);
  border-radius: 999px;
  padding: 7px 14px 7px 11px;
  box-shadow: 0 3px 10px rgba(30,40,20,0.18);
}
.hud-clock-icon { display: grid; place-items: center; color: var(--ui-green-dark); }
.hud-clock-icon svg { width: 18px; height: 18px; }
.hud-clock-time {
  font-variant-numeric: tabular-nums;
  font-weight: 700; font-size: 17px; letter-spacing: 0.5px;
  color: #2c3a24;
}
.hud-clock-phase {
  font-size: 11px; text-transform: uppercase; letter-spacing: 1px;
  color: var(--ui-ink-soft);
  border-left: 1px solid rgba(90,105,75,0.35);
  padding-left: 8px;
}
.hud-clock-phase[data-night="1"] { color: #4b5c8a; }

.hud-day {
  font-size: 12px; font-weight: 700; letter-spacing: 0.6px;
  color: #f6f1dc;
  text-shadow: 0 1px 2px rgba(20,30,10,0.7);
  background: rgba(52,68,38,0.42);
  border: 1px solid rgba(255,255,255,0.18);
  border-radius: 999px;
  padding: 6px 12px;
  backdrop-filter: blur(4px);
}

.hud-center { flex: 1; display: flex; justify-content: center; align-items: center; min-width: 0; min-height: 40px; }
.hud-city {
  display: flex; align-items: center; gap: 8px;
  font-family: Georgia, "Times New Roman", serif;
  font-size: 17px; letter-spacing: 1.2px;
  color: #fbf7e6;
  text-shadow: 0 1px 3px rgba(15,25,10,0.75);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.hud-city-dot {
  width: 9px; height: 9px; border-radius: 50%;
  background: #cfe08a; box-shadow: 0 0 0 3px rgba(207,224,138,0.25);
}

.hud-right { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.hud-stack { display: flex; flex-direction: row; gap: 8px; align-items: center; }
.hud-badge {
  display: flex; align-items: center; gap: 6px;
  font-size: 9.5px; font-weight: 700; letter-spacing: 0.7px;
  text-transform: uppercase;
  color: #eef3dc;
  background: rgba(52, 68, 38, 0.55);
  border: 1px solid rgba(255,255,255,0.18);
  border-radius: 999px;
  padding: 4px 10px;
  backdrop-filter: blur(4px);
}
.hud-badge-dot { width: 6px; height: 6px; border-radius: 50%; background: #d9c46a; box-shadow: 0 0 0 3px rgba(217,196,106,0.22); }

.hud-pill {
  display: flex; align-items: center; gap: 9px;
  justify-content: flex-start;
  background: linear-gradient(180deg, rgba(250,247,232,0.96), rgba(233,225,200,0.94));
  border: 1px solid var(--ui-edge);
  border-radius: 12px;
  padding: 5px 12px 5px 9px;
  min-width: 108px;
  box-shadow: 0 3px 10px rgba(30,40,20,0.18);
}
.hud-pill-icon {
  display: grid; place-items: center;
  width: 30px; height: 30px; border-radius: 9px;
  color: #f6f2df;
  background: linear-gradient(160deg, #8fae57, #5d7c33);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.35);
}
.hud-pill-icon svg { width: 18px; height: 18px; }
.hud-pop .hud-pill-icon { background: linear-gradient(160deg, #7fa9c9, #4a7397); }
.hud-pill-body { display: flex; flex-direction: column; line-height: 1.05; }
.hud-pill-label {
  font-size: 9.5px; text-transform: uppercase; letter-spacing: 1.1px;
  color: var(--ui-ink-soft); font-weight: 700;
}
.hud-pill-value {
  font-size: 14px; font-weight: 800; color: #2c3a24;
  font-variant-numeric: tabular-nums;
}
.hud-pill-value[data-empty="1"] { color: #87917c; }

/* -------------------------------------------------------------- Toolbar */
.toolbar {
  position: fixed;
  left: 50%; bottom: 14px;
  transform: translateX(-50%);
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px;
  background: linear-gradient(180deg, rgba(247,242,224,0.97), rgba(228,219,192,0.96));
  border: 1px solid var(--ui-edge);
  border-radius: 20px;
  box-shadow: var(--ui-panel-shadow), inset 0 1px 0 rgba(255,255,255,0.7);
  z-index: 20;
  max-width: calc(100vw - 24px);
  font-family: "Trebuchet MS", "Segoe UI", system-ui, sans-serif;
}

.toolbar-time { display: flex; align-items: center; gap: 6px; }
.tb-round {
  width: 38px; height: 38px;
  display: grid; place-items: center;
  border-radius: 50%;
  border: 1px solid #a99d7c;
  background: linear-gradient(180deg, #fffdf2, #e6dec4);
  color: #3f512f;
  cursor: pointer;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
  box-shadow: 0 2px 4px rgba(40,50,25,0.18);
}
.tb-round:hover { transform: translateY(-1px); box-shadow: 0 4px 9px rgba(40,50,25,0.25); }
.tb-round:active { transform: translateY(1px); }
.tb-round svg { width: 19px; height: 19px; }

.tb-speed {
  min-width: 46px; height: 32px;
  border-radius: 999px;
  border: 1px solid #a99d7c;
  background: linear-gradient(180deg, #fffdf2, #e9e1c8);
  color: #35451f;
  font-weight: 800; font-size: 13px;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
}

.toolbar-divider {
  width: 1px; align-self: stretch; margin: 4px 2px;
  background: linear-gradient(180deg, transparent, rgba(120,110,80,0.45), transparent);
}
.toolbar-list { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
.toolbar-list::-webkit-scrollbar { display: none; }

.toolbar-sep {
  width: 1px; align-self: stretch; margin: 6px 2px;
  background: linear-gradient(180deg, transparent, rgba(120,110,80,0.4), transparent);
}

.tb-item {
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  min-width: 58px;
  padding: 7px 8px 6px;
  border-radius: 13px;
  border: 1px solid transparent;
  background: transparent;
  color: #3d4b31;
  cursor: pointer;
  transition: background 0.12s ease, transform 0.12s ease, border-color 0.12s ease;
}
.tb-item:hover { background: rgba(255,255,255,0.55); }
.tb-item .tb-icon { display: grid; place-items: center; width: 26px; height: 26px; }
.tb-item .tb-icon svg { width: 22px; height: 22px; }
.tb-item .tb-label { font-size: 9.5px; font-weight: 700; letter-spacing: 0.3px; white-space: nowrap; }
.tb-item.is-active {
  background: linear-gradient(180deg, #ffffff, #efe8d1);
  border-color: #a99d7c;
  box-shadow: inset 0 1px 0 #fff, 0 2px 5px rgba(40,50,25,0.18);
  color: #2f4a1f;
}
.tb-item[data-toggle="1"] { color: #2f6b2a; }
.tb-item[data-toggle="1"] .tb-icon {
  background: rgba(111,143,63,0.18);
  border-radius: 8px;
  box-shadow: inset 0 0 0 1px rgba(111,143,63,0.35);
}

/* --------------------------------------------------------------- Minimap */
.minimap {
  position: fixed; right: 14px; bottom: 86px;
  width: 148px;
  padding: 8px;
  border-radius: var(--ui-radius);
  background: linear-gradient(180deg, rgba(247,242,224,0.95), rgba(228,219,192,0.94));
  border: 1px solid var(--ui-edge);
  box-shadow: var(--ui-panel-shadow);
  z-index: 19;
  font-family: "Trebuchet MS", "Segoe UI", system-ui, sans-serif;
}
.minimap.is-hidden { display: none; }
.minimap-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; }
.minimap-title { font-size: 10px; font-weight: 800; letter-spacing: 1.2px; text-transform: uppercase; color: #4a5a42; }
.minimap-sub { font-size: 9.5px; color: #7b8570; font-variant-numeric: tabular-nums; }
.minimap-canvas { display: block; width: 100% !important; max-width: 100%; height: auto !important; border-radius: 7px; cursor: crosshair; }
.minimap-foot { margin-top: 6px; font-size: 9px; color: #7b8570; text-align: center; }

/* ------------------------------------------------------------ Info panel */
.info-card {
  position: fixed;
  left: 14px; bottom: 86px;
  display: flex; align-items: center; gap: 10px;
  min-width: 208px;
  padding: 9px 34px 9px 9px;
  border-radius: var(--ui-radius);
  background: linear-gradient(180deg, rgba(247,242,224,0.97), rgba(228,219,192,0.95));
  border: 1px solid var(--ui-edge);
  box-shadow: var(--ui-panel-shadow);
  z-index: 19;
  font-family: "Trebuchet MS", "Segoe UI", system-ui, sans-serif;
  animation: info-in 0.18s ease-out;
}
.info-card.is-hidden { display: none; }
@keyframes info-in { from { transform: translateY(6px); opacity: 0; } to { transform: none; opacity: 1; } }
.info-swatch {
  width: 42px; height: 42px; border-radius: 10px;
  border: 1px solid rgba(70,60,35,0.35);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.4);
  flex: none;
}
.info-title { font-weight: 800; font-size: 14px; color: #2c3a24; }
.info-meta { font-size: 10.5px; color: #6c7561; font-variant-numeric: tabular-nums; }
.info-elev { font-size: 10.5px; color: #6c7561; }
.info-close {
  position: absolute; top: 5px; right: 6px;
  width: 22px; height: 22px;
  display: grid; place-items: center;
  border: none; background: transparent; color: #83795f; cursor: pointer;
  border-radius: 50%;
}
.info-close:hover { background: rgba(0,0,0,0.07); }
.info-close svg { width: 13px; height: 13px; }

/* --------------------------------------------------------- Panel bantuan */
.panel-backdrop {
  position: fixed; inset: 0; z-index: 40;
  background: rgba(24, 32, 18, 0.5);
  backdrop-filter: blur(3px);
  display: grid; place-items: center;
  padding: 18px;
  font-family: "Trebuchet MS", "Segoe UI", system-ui, sans-serif;
}
.panel-backdrop.is-hidden { display: none; }
.panel {
  width: min(520px, 100%);
  max-height: min(640px, 88vh);
  overflow: auto;
  background: linear-gradient(180deg, #faf6e8, #efe7cf);
  border: 1px solid #c3b78f;
  border-radius: 18px;
  box-shadow: 0 24px 60px rgba(15,25,10,0.45);
  padding: 18px 20px 16px;
  color: var(--ui-ink);
}
.panel-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.panel-head h2 { font-family: Georgia, serif; font-size: 21px; letter-spacing: 0.4px; }
.panel-close {
  width: 32px; height: 32px; display: grid; place-items: center;
  border-radius: 50%; border: 1px solid #c3b78f; background: #fdfaf0; color: #6b6350; cursor: pointer;
}
.panel-close svg { width: 16px; height: 16px; }
.panel-lead { font-size: 13px; line-height: 1.55; color: #4a5a42; margin-bottom: 14px; }
.help-list { list-style: none; display: grid; gap: 10px; margin-bottom: 16px; }
.help-list li { display: flex; gap: 12px; align-items: flex-start; }
.help-icon {
  flex: none; width: 36px; height: 36px; display: grid; place-items: center;
  border-radius: 10px; color: #45602c;
  background: linear-gradient(160deg, #eef3dd, #dbe4bf);
  border: 1px solid #c4cd9f;
}
.help-icon svg { width: 19px; height: 19px; }
.help-text { font-size: 12.5px; line-height: 1.5; color: #415038; }
.panel-foot { display: flex; justify-content: flex-end; gap: 8px; }
.btn {
  border-radius: 999px; padding: 9px 18px; font-size: 13px; font-weight: 700;
  border: 1px solid #b3a780; background: #fdfaf0; color: #3f4a35; cursor: pointer;
}
.btn-primary { background: linear-gradient(180deg, #87a552, #5f8033); border-color: #4f6b2a; color: #fbfbe9; }
.btn-primary:hover { filter: brightness(1.05); }

/* ------------------------------------------------------------------ Toast */
.toast-host {
  position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%);
  display: flex; flex-direction: column; gap: 8px; align-items: center;
  z-index: 30; pointer-events: none;
  font-family: "Trebuchet MS", "Segoe UI", system-ui, sans-serif;
}
.toast {
  background: rgba(38, 50, 28, 0.92);
  color: #f6f2df;
  padding: 9px 16px;
  border-radius: 999px;
  font-size: 12.5px; font-weight: 600;
  border: 1px solid rgba(255,255,255,0.15);
  box-shadow: 0 6px 18px rgba(15,25,10,0.35);
  animation: toast-in 0.2s ease-out;
}
@keyframes toast-in { from { transform: translateY(8px); opacity: 0; } to { transform: none; opacity: 1; } }

/* ------------------------------------------------------- Loading / error */
#loading {
  position: fixed; inset: 0; z-index: 50;
  display: grid; place-items: center;
  background: radial-gradient(circle at 50% 35%, #2b3a22, #16200f 70%);
  color: #f2ecd6;
  font-family: "Trebuchet MS", "Segoe UI", system-ui, sans-serif;
  transition: opacity 0.35s ease;
}
#loading.is-gone { opacity: 0; pointer-events: none; }
.loading-card { display: grid; gap: 10px; justify-items: center; text-align: center; padding: 20px; }
.loading-title { font-family: Georgia, serif; font-size: 26px; letter-spacing: 2px; }
.loading-sub { font-size: 12.5px; color: #c9d2b4; max-width: 340px; line-height: 1.5; }
.loading-bar { width: 180px; height: 5px; border-radius: 999px; background: rgba(255,255,255,0.14); overflow: hidden; }
.loading-bar > span {
  display: block; height: 100%; width: 40%; border-radius: 999px;
  background: linear-gradient(90deg, #8fae57, #d8e6a3);
  animation: load-slide 1.1s ease-in-out infinite;
}
@keyframes load-slide { 0% { transform: translateX(-110%); } 100% { transform: translateX(320%); } }
.loading-error { color: #ffb4a2; font-size: 12px; line-height: 1.5; max-width: 420px; }

.ecobox-ui { position: fixed; inset: 0; pointer-events: none; z-index: 10; }
.ecobox-ui > * { pointer-events: auto; }
.ecobox-ui .hud-top, .ecobox-ui .toolbar, .ecobox-ui .minimap, .ecobox-ui .info-card,
.ecobox-ui .panel-backdrop, .ecobox-ui .toast-host, .ecobox-ui .rotate-overlay { position: fixed; }

/* ----------------------------------------------------- Anjuran Landscape */
.rotate-overlay {
  position: fixed; inset: 0; z-index: 45;
  display: grid; place-items: center;
  padding: 20px;
  background: radial-gradient(circle at 50% 35%, rgba(43, 58, 34, 0.96), rgba(18, 27, 13, 0.97) 75%);
  backdrop-filter: blur(6px);
  font-family: "Trebuchet MS", "Segoe UI", system-ui, sans-serif;
}
.rotate-overlay.is-hidden { display: none; }
.rotate-card {
  width: min(360px, 100%);
  display: grid; gap: 12px; justify-items: center; text-align: center;
  padding: 24px 20px 20px;
  border-radius: 20px;
  background: linear-gradient(180deg, #faf6e8, #efe7cf);
  border: 1px solid #c3b78f;
  box-shadow: 0 24px 60px rgba(10, 18, 8, 0.55);
  color: var(--ui-ink);
}
.rotate-icon {
  width: 64px; height: 64px;
  display: grid; place-items: center;
  border-radius: 16px;
  background: linear-gradient(160deg, #eef3dd, #dbe4bf);
  border: 1px solid #c4cd9f;
  color: #45602c;
}
.rotate-icon svg {
  width: 34px; height: 34px;
  animation: rotate-nudge 2.2s ease-in-out infinite;
}
@keyframes rotate-nudge {
  0%, 20% { transform: rotate(0deg); }
  50%, 75% { transform: rotate(-90deg); }
  100% { transform: rotate(0deg); }
}
.rotate-title { font-family: Georgia, serif; font-size: 20px; color: #253022; }
.rotate-desc { font-size: 12.5px; line-height: 1.55; color: #4a5a42; }
.rotate-actions { width: 100%; display: grid; gap: 8px; margin-top: 4px; }
.rotate-actions .btn { width: 100%; padding: 11px 16px; }
.rotate-skip {
  border: none; background: transparent;
  color: #6b765f; font-size: 11.5px; font-weight: 600;
  padding: 6px; cursor: pointer; text-decoration: underline;
}
.rotate-skip:hover { color: #3d4b31; }

/* ------------------------------------------------------- Layar kecil */
@media (max-width: 720px) {
  .hud-top { min-height: 48px; height: auto; align-items: center; padding: 6px 8px; gap: 6px; }
  .hud-left, .hud-center { min-height: 0; }
  .hud-day { display: none; }
  .hud-city { font-size: 13px; letter-spacing: 0.6px; }
  .hud-pill { min-width: 0; padding: 4px 9px 4px 7px; gap: 6px; }
  .hud-pill-icon { width: 24px; height: 24px; border-radius: 7px; }
  .hud-pill-icon svg { width: 15px; height: 15px; }
  .hud-pill-label { display: none; }
  .hud-pill-value { font-size: 12px; }
  .hud-clock { padding: 5px 10px 5px 8px; gap: 6px; }
  .hud-clock-time { font-size: 14px; }
  .hud-clock-phase { display: none; }
  .hud-badge { display: none; }
  .hud-right { gap: 4px; }
  .hud-stack { gap: 4px; }

  /*
   * Layar HP: kontrol waktu jadi kapsul kecil di kiri bawah, dan bilah alat
   * hanya berisi ikon serta bisa digeser ke samping (tidak meluber).
   */
  .toolbar {
    left: 8px; right: 8px; bottom: 8px;
    transform: none;
    padding: 6px;
    gap: 6px;
    border-radius: 16px;
    width: auto;
    max-width: none;
  }
  .toolbar-time {
    flex: none;
    gap: 4px;
    padding-right: 6px;
    border-right: 1px solid rgba(120, 110, 80, 0.35);
  }
  .tb-round { width: 30px; height: 30px; }
  .tb-round svg { width: 15px; height: 15px; }
  .tb-speed { min-width: 34px; height: 26px; font-size: 10.5px; }
  .toolbar-divider { display: none; }
  .toolbar-list {
    flex: 1 1 auto;
    min-width: 0;
    gap: 2px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }
  .toolbar-list::-webkit-scrollbar { display: none; }
  .toolbar-sep { margin: 4px 1px; }
  .tb-item {
    min-width: 40px;
    padding: 4px 4px 3px;
    border-radius: 10px;
  }
  .tb-item .tb-icon { width: 20px; height: 20px; }
  .tb-item .tb-icon svg { width: 18px; height: 18px; }
  .tb-item .tb-label { display: none; }

  .minimap { right: 8px; bottom: 62px; width: 104px; padding: 6px; }
  .minimap-foot { display: none; }
  .minimap-head { margin-bottom: 4px; }
  .info-card { left: 8px; bottom: 62px; min-width: 0; }
}
@media (max-width: 420px) {
  .hud-city { display: none; }
  .minimap { width: 88px; }
  .minimap-title { font-size: 9px; }
  .tb-item { min-width: 36px; }
}

/* ------------------------------------------- Layar HP menyamping (Landscape) */
@media (orientation: landscape) and (max-height: 540px) {
  .hud-top {
    height: 46px;
    padding: max(5px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) 5px max(12px, env(safe-area-inset-left));
    gap: 8px;
  }
  .hud-clock { padding: 4px 10px 4px 8px; gap: 6px; }
  .hud-clock-icon svg { width: 15px; height: 15px; }
  .hud-clock-time { font-size: 14px; }
  .hud-clock-phase { font-size: 9.5px; padding-left: 6px; }
  .hud-day { padding: 4px 9px; font-size: 11px; }
  .hud-city { font-size: 14px; letter-spacing: 0.8px; }

  .hud-right { flex-direction: row; align-items: center; gap: 6px; }
  .hud-stack { flex-direction: row; align-items: center; gap: 6px; }
  .hud-badge { display: none; }
  .hud-pill { min-width: 0; padding: 3px 9px 3px 6px; gap: 6px; border-radius: 10px; }
  .hud-pill-icon { width: 24px; height: 24px; border-radius: 7px; }
  .hud-pill-icon svg { width: 14px; height: 14px; }
  .hud-pill-label { font-size: 8px; letter-spacing: 0.7px; }
  .hud-pill-value { font-size: 12px; }

  .toolbar {
    bottom: max(8px, env(safe-area-inset-bottom));
    padding: 5px 10px;
    gap: 7px;
    border-radius: 16px;
    max-width: calc(100vw - max(20px, env(safe-area-inset-left) + env(safe-area-inset-right)));
  }
  .toolbar-time { gap: 4px; }
  .tb-round { width: 32px; height: 32px; }
  .tb-round svg { width: 16px; height: 16px; }
  .tb-speed { min-width: 38px; height: 28px; font-size: 11.5px; }
  .toolbar-divider { margin: 2px 1px; }
  .toolbar-list { gap: 3px; }
  .tb-item { min-width: 44px; padding: 4px 5px 3px; border-radius: 10px; gap: 1px; }
  .tb-item .tb-icon { width: 20px; height: 20px; }
  .tb-item .tb-icon svg { width: 18px; height: 18px; }
  .tb-item .tb-label { font-size: 8.5px; }

  .minimap {
    right: max(10px, env(safe-area-inset-right));
    bottom: calc(64px + env(safe-area-inset-bottom));
    width: 110px;
    padding: 6px;
  }
  .minimap-head { margin-bottom: 4px; }
  .minimap-foot { display: none; }

  .info-card {
    left: max(10px, env(safe-area-inset-left));
    bottom: calc(64px + env(safe-area-inset-bottom));
    min-width: 180px;
    padding: 7px 28px 7px 7px;
  }
  .info-swatch { width: 34px; height: 34px; }
  .toast-host { bottom: calc(68px + env(safe-area-inset-bottom)); }
  .panel { max-height: 88vh; padding: 14px 16px; }
}
@media (orientation: landscape) and (max-height: 390px) {
  .tb-item .tb-label { display: none; }
  .tb-item { min-width: 38px; padding: 5px; }
  .minimap { bottom: calc(54px + env(safe-area-inset-bottom)); width: 96px; }
  .info-card { bottom: calc(54px + env(safe-area-inset-bottom)); }
}
`;

/** Suntikkan CSS sekali saja. */
export function injectStyles(doc = document) {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = UI_CSS;
  doc.head.appendChild(style);
}
