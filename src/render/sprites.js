// src/render/sprites.js
// Palet alami realistis untuk properti alam (pohon berdaun lebar, pinus,
// semak berbunga, dan batu berlumut). Semua digambar sebagai vektor & atlas
// Canvas — tidak ada emoji.

export const TREE_STYLES = {
  broadleaf: {
    trunk: "#594330",
    trunkLight: "#765c43",
    trunkDark: "#3c2c1e",
    shadow: "rgba(22, 38, 18, 0.24)",
    // 5 tingkat warna: bayangan dalam -> teduh -> tengah -> sinar -> kilau puncak
    leaves: ["#243d20", "#355828", "#4d7833", "#6e9842", "#96b858"],
    variants: [
      ["#243d20", "#355828", "#4d7833", "#6e9842", "#96b858"], // hijau zamrud rimba
      ["#2b4422", "#41632c", "#5b8438", "#7da348", "#a4c05e"], // hijau padang cerah
      ["#2d4220", "#465e2a", "#637c34", "#889a44", "#b0b85c"], // zaitun hangat alami
      ["#1f3822", "#2e512c", "#426d35", "#608c42", "#86ad56"], // rimba teduh dalam
    ],
  },
  pine: {
    trunk: "#4f3a28",
    trunkLight: "#6b523b",
    trunkDark: "#342518",
    shadow: "rgba(20, 34, 18, 0.24)",
    leaves: ["#1c331d", "#284826", "#37602e", "#4e7c3a", "#6f9c4b"],
    variants: [
      ["#1c331d", "#284826", "#37602e", "#4e7c3a", "#6f9c4b"], // cemara dalam
      ["#203824", "#2e4f31", "#3e693c", "#56854a", "#77a35a"], // pinus kebiruan sejuk
      ["#23391c", "#345225", "#466d2e", "#618a3c", "#83a84f"], // pinus hangat
      ["#192e1a", "#244123", "#33582c", "#487236", "#668f46"], // cemara tua
    ],
  },
  bush: {
    trunk: "#4a3a26",
    shadow: "rgba(22, 38, 18, 0.18)",
    leaves: ["#2e4c23", "#446b2f", "#5e893c", "#82ab4e"],
    flowers: ["#f7f3de", "#f4d97a", "#d9c6e8"],
  },
};

export const ROCK_STYLE = {
  base: "#8a877d",
  light: "#aea99c",
  highlight: "#c9c4b6",
  dark: "#605e56",
  crevice: "rgba(38, 35, 29, 0.42)",
  moss: "#5c7d38",
  mossLight: "#7fa04b",
  shadow: "rgba(26, 32, 22, 0.22)",
};

/** Jenis properti yang bisa muncul di sebuah ubin. */
export const PROP_TYPES = {
  broadleaf: "broadleaf",
  pine: "pine",
  bush: "bush",
  rock: "rock",
  reed: "reed",
};
