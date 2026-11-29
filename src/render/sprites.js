// src/render/sprites.js
// Definisi sprite vektor untuk properti tanah (pohon, batu, semak, rumput
// liar). Semua digambar dengan path Canvas — tidak ada emoji.

export const TREE_STYLES = {
  broadleaf: {
    trunk: "#5b4530",
    shadow: "rgba(28,44,20,0.22)",
    leaves: ["#2f5227", "#3f6b2f", "#55833a", "#6f9c49"],
  },
  pine: {
    trunk: "#54402c",
    shadow: "rgba(24,40,18,0.22)",
    leaves: ["#29471f", "#355a26", "#456f2e", "#5a8739"],
  },
  bush: {
    trunk: "#4a3a26",
    shadow: "rgba(28,44,20,0.18)",
    leaves: ["#3a5c2b", "#4c7333", "#63903f"],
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
