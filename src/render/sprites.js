// src/render/sprites.js
// Definisi sprite vektor untuk properti tanah (pohon, batu, semak, rumput
// liar). Semua digambar dengan path Canvas — tidak ada emoji.

export const TREE_STYLES = {
  broadleaf: {
    trunk: "#5b4530",
    shadow: "rgba(28,44,20,0.22)",
    leaves: ["#35592b", "#457335", "#5a8a3f", "#74a04e"],
  },
  pine: {
    trunk: "#54402c",
    shadow: "rgba(24,40,18,0.22)",
    leaves: ["#2d4d22", "#3b622a", "#4c7a33", "#639340"],
  },
  bush: {
    trunk: "#4a3a26",
    shadow: "rgba(28,44,20,0.18)",
    leaves: ["#4c7333", "#5f8a3d", "#78a44c"],
  },
};

export const ROCK_STYLE = {
  base: "#8b8a80",
  light: "#a6a59a",
  dark: "#6c6b62",
  shadow: "rgba(30,36,26,0.20)",
};

/** Jenis properti yang bisa muncul di sebuah ubin. */
export const PROP_TYPES = {
  broadleaf: "broadleaf",
  pine: "pine",
  bush: "bush",
  rock: "rock",
  reed: "reed",
};
