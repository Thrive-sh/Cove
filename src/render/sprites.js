// src/render/sprites.js
// Palet alami realistis untuk properti alam (pohon berdaun lebar, pinus/cemara,
// semak berbunga, dan batu berlumut). Semua digambar sebagai vektor & atlas
// Canvas resolusi tinggi — tanpa emoji.

export const TREE_STYLES = {
  broadleaf: {
    trunk: "#5c432e",
    trunkLight: "#7e6145",
    trunkDark: "#382719",
    barkFurrow: "rgba(32, 20, 12, 0.42)",
    shadow: "rgba(20, 34, 16, 0.26)",
    // 5 tingkat warna: bayangan dalam -> teduh -> tengah -> sinar -> kilau puncak
    leaves: ["#20381b", "#315324", "#4b7630", "#6f9a40", "#9bc05a"],
    variants: [
      ["#20381b", "#315324", "#4b7630", "#6f9a40", "#9bc05a"], // hijau zamrud rimba
      ["#27401e", "#3d6028", "#588234", "#7da546", "#a8c75f"], // hijau padang cerah
      ["#2a3e1c", "#425b27", "#607932", "#859b43", "#b2be5e"], // zaitun hangat alami
      ["#1b331e", "#2b4d28", "#3f6a32", "#5d8a3f", "#87b055"], // rimba teduh dalam
    ],
  },
  pine: {
    trunk: "#513926",
    trunkLight: "#70533b",
    trunkDark: "#312115",
    barkFurrow: "rgba(28, 18, 10, 0.45)",
    shadow: "rgba(18, 30, 16, 0.26)",
    leaves: ["#172e19", "#244322", "#345d2b", "#4c7b38", "#709d4a"],
    variants: [
      ["#172e19", "#244322", "#345d2b", "#4c7b38", "#709d4a"], // cemara dalam
      ["#1b3320", "#294a2d", "#3a6539", "#548348", "#78a45b"], // pinus kebiruan sejuk
      ["#1f3519", "#304e22", "#436a2c", "#5f883a", "#83aa4e"], // pinus hangat
      ["#152917", "#213c20", "#2f5429", "#466f34", "#669045"], // cemara tua
    ],
  },
  bush: {
    trunk: "#4a3824",
    shadow: "rgba(20, 34, 16, 0.20)",
    leaves: ["#29461e", "#3f662b", "#5b8639", "#83ad4e"],
    flowers: ["#fbf6e2", "#f6da78", "#dfc8f0", "#f4b4be"],
  },
};

export const ROCK_STYLE = {
  base: "#868277",
  light: "#aba698",
  highlight: "#cbc6b7",
  dark: "#5c5950",
  crevice: "rgba(34, 31, 26, 0.48)",
  strata: "rgba(64, 60, 52, 0.34)",
  moss: "#577833",
  mossLight: "#7da048",
  shadow: "rgba(24, 30, 20, 0.24)",
};

/** Jenis properti yang bisa muncul di sebuah ubin. */
export const PROP_TYPES = {
  broadleaf: "broadleaf",
  pine: "pine",
  bush: "bush",
  rock: "rock",
  reed: "reed",
};
