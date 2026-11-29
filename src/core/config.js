// src/core/config.js
// Loader konfigurasi global & konstanta.
//
// JSON diimpor memakai "import attributes" (with { type: "json" }) supaya
// berjalan konsisten di browser modern maupun Node.js (dipakai oleh test).

import gameConfig from "../../config/game.config.json" with { type: "json" };
import balance from "../../config/balance.json" with { type: "json" };
import featureFlags from "../../config/feature-flags.json" with { type: "json" };

export const config = {
  ...gameConfig,
  balance,
  featureFlags,
};

export function getBalance(key) {
  return config.balance[key];
}

export function isFeatureEnabled(key) {
  return config.featureFlags[key] === true;
}
