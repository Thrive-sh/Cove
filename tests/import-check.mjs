// tests/import-check.mjs
// Pastikan SETIAP modul di src/ bisa di-parse dan dievaluasi sebagai modul.
//
// `node --check` hanya memeriksa sintaks file tunggal; file yang terpotong
// (mis. template string tanpa penutup) tetap lolos cek sintaks tetapi baru
// meledak saat diimpor browser. Skrip ini menangkap kasus tersebut.

import { readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

function collect(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collect(full, acc);
    else if (entry.endsWith(".js")) acc.push(full);
  }
  return acc;
}

const files = collect(join(root, "src"));
let failed = 0;

for (const file of files) {
  try {
    await import(pathToFileURL(file).href);
  } catch (error) {
    const msg = String(error && error.message);
    // Modul UI memang butuh DOM; error "document is not defined" wajar di Node.
    const needsDom = /document is not defined|window is not defined|navigator is not defined/.test(msg);
    if (!needsDom) {
      console.error("GAGAL impor " + relative(root, file) + ": " + msg);
      failed++;
    }
  }
}

console.log(
  failed === 0
    ? `Semua ${files.length} modul src/ berhasil diimpor.`
    : `${failed} modul gagal diimpor.`,
);
process.exit(failed === 0 ? 0 : 1);
