// src/core/logger.js
// Log debug / release. Matikan di produksi untuk hemat performa.

export const logger = {
  debug: (...args) => {
    if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
      console.log("[Cove]", ...args);
    }
  },
  info: (...args) => console.info("[Cove]", ...args),
  warn: (...args) => console.warn("[Cove]", ...args),
  error: (...args) => console.error("[Cove]", ...args),
};
