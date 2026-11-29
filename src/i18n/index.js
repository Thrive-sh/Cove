// src/i18n/index.js
// Loader bahasa (Indonesia default, English tersedia).
//
// JSON diimpor dengan "import attributes" supaya valid di browser modern
// maupun Node.js.

import id from "./id.json" with { type: "json" };
import en from "./en.json" with { type: "json" };

const languages = { id, en };
let current = "id";

export function setLang(lang) {
  if (languages[lang]) current = lang;
}

/** Terjemahan dengan fallback: kunci -> bahasa aktif -> id -> kunci. */
export function t(key) {
  const active = languages[current] || {};
  return active[key] || languages.id[key] || key;
}

export function getLang() {
  return current;
}

export function getLanguages() {
  return Object.keys(languages);
}
