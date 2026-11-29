// tests/run.mjs
// Pemuat tes. Jalankan: node tests/run.mjs
//
// Memakai test runner bawaan Node (node:test) — tanpa dependensi npm.

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { readdirSync, statSync } from "node:fs";

const here = dirname(fileURLToPath(import.meta.url));

function collect(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collect(full, acc);
    else if (entry.endsWith(".test.mjs")) acc.push(full);
  }
  return acc;
}

const files = collect(here).sort();
if (!files.length) {
  console.error("Tidak ada file *.test.mjs di tests/");
  process.exit(1);
}

const args = files.map((f) => f.replace(process.cwd() + "/", ""));
const result = spawnSync(process.execPath, ["--test", ...args], { stdio: "inherit" });
process.exit(result.status ?? 1);
