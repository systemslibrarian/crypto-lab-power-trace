// Deterministic bundle-size budget. Fails if the gzipped production assets drift
// past generous ceilings (~1.5x current), so slow bloat is caught in CI, not later.
// Run after `npm run build`.
//
// The first two limits hold for the page's first paint: the index entry and its stylesheet, with
// the same numbers as before the Python Challenge existed. The Challenge arrives later in files of
// its own: the panel with its stylesheet when the reader comes near it, and Python's loader with the first run.
// Each of them has its own limit, and a file that no limit names is an error.
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const ASSET_DIR = "dist/assets";
const KIB = 1024;
const BUDGETS = [
  { name: "JS", files: /^index-.*\.js$/, limit: 26 * KIB },
  { name: "CSS", files: /^index-.*\.css$/, limit: 6 * KIB },
  { name: "Challenge JS (late)", files: /^student-challenge-.*\.js$/, limit: 32 * KIB },
  { name: "Challenge CSS (late)", files: /^student-challenge-.*\.css$/, limit: 5 * KIB },
  { name: "Python loader JS (late)", files: /^runtime-.*\.js$/, limit: 10 * KIB },
]; // gzipped bytes

let files;
try {
  files = readdirSync(ASSET_DIR).filter((f) => f.endsWith(".js") || f.endsWith(".css"));
} catch {
  console.error(`No build found at ${ASSET_DIR}. Run "npm run build" first.`);
  process.exit(1);
}

let failed = false;
for (const { name, files: pattern, limit } of BUDGETS) {
  const own = files.filter((f) => pattern.test(f));
  const used = own.reduce((sum, f) => sum + gzipSync(readFileSync(join(ASSET_DIR, f))).length, 0);
  const pct = ((used / limit) * 100).toFixed(0);
  const status = own.length === 0 ? "GONE" : used <= limit ? "OK  " : "OVER";
  if (status !== "OK  ") failed = true;
  console.log(`${status} ${name.padEnd(23)} ${(used / KIB).toFixed(2)} KiB gzip / ${(limit / KIB).toFixed(0)} KiB budget (${pct}%)`);
}

for (const f of files) {
  if (BUDGETS.some(({ files: pattern }) => pattern.test(f))) continue;
  failed = true;
  console.log(`NONE ${f} belongs to no budget`);
}

// The entry must not load a late file at once: neither from index.html nor with a static import.
const page = readFileSync("dist/index.html", "utf8");
const loadedAtOnce = [...page.matchAll(/assets\/([\w-]+\.(?:js|css))/g)].map((match) => match[1]);
for (const f of files.filter((name) => /^index-.*\.js$/.test(name))) {
  const source = readFileSync(join(ASSET_DIR, f), "utf8");
  for (const match of source.matchAll(/(?:^|[;}])import(?:[^("';]*from)?["']\.\/([\w-]+\.js)["']/g)) loadedAtOnce.push(match[1]);
}
for (const f of loadedAtOnce) {
  if (/^index-/.test(f)) continue;
  failed = true;
  console.log(`FAIL ${f} is loaded with the first paint`);
}

if (failed) {
  console.error("\nBundle-size budget exceeded. Trim the bundle or, if intentional, raise the budget in scripts/check-bundle-size.mjs.");
  process.exit(1);
}
console.log("\nBundle within budget.");
