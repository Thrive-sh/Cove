// src/render/tileset.js
// Registri tampilan tanah: warna permukaan, warna tebing, dan warna aksen.
// TIDAK memakai emoji — semua bentuk digambar sebagai vektor Canvas/SVG
// (lihat src/render/props.js untuk pohon, batu, dan semak).

export const TERRAIN_VISUALS = {
  deepWater: {
    surface: "#3a7389",
    cliff: "#26505f",
    foam: "rgba(214,240,244,0.55)",
    kind: "water",
    label: "Air Dalam",
  },
  water: {
    surface: "#4f94a8",
    cliff: "#2f6274",
    foam: "rgba(226,246,248,0.6)",
    kind: "water",
    label: "Air",
  },
  sand: {
    surface: "#cbb57e",
    cliff: "#a08a56",
    foam: "rgba(255,250,235,0.45)",
    kind: "land",
    label: "Pasir",
  },
  grass: {
    surface: "#8aa853",
    cliff: "#5f7d3c",
    foam: "rgba(240,250,230,0.35)",
    kind: "land",
    label: "Rumput",
  },
  forest: {
    surface: "#6d9142",
    cliff: "#4f6b33",
    foam: "rgba(240,250,230,0.3)",
    kind: "land",
    label: "Hutan",
  },
  mountain: {
    surface: "#9d9c8d",
    cliff: "#75736a",
    foam: "rgba(255,255,255,0.25)",
    kind: "land",
    label: "Batu",
  },
  fire: {
    surface: "#c4552f",
    cliff: "#5a2b1a",
    foam: "rgba(255,214,102,0.3)",
    kind: "land",
    label: "Terbakar",
  },
};

export const FALLBACK_VISUAL = TERRAIN_VISUALS.grass;

/** Warna dasar untuk peta kecil / legenda. */
export const TILE_COLORS = Object.fromEntries(
  Object.entries(TERRAIN_VISUALS).map(([key, v]) => [key, v.surface]),
);

export function getVisual(tile) {
  return TERRAIN_VISUALS[tile] || FALLBACK_VISUAL;
}

/** Apakah tile ini termasuk perairan? */
export function isWaterTile(tile) {
  return tile === "water" || tile === "deepWater";
}
