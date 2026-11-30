// Budgets for what loads at start (docs/REVAMP-PLAN.md §3.5). Run after `pnpm build`:
//   node scripts/check-size.mjs [dist folder]
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { gzipSync } from "node:zlib";

const KB = 1000;
/** Compressed. Startup code: the entry, the app, and all they import statically. */
const BUDGET = { js: 200 * KB, css: 30 * KB };

const dist = process.argv[2] ?? "dist";
const assets = join(dist, "assets");
const read = (f) => readFileSync(join(assets, f), "utf8");
const gzip = (f) => gzipSync(read(f)).length;

const entry = basename(
  /src="[^"]*\/([^"/]+\.js)"/.exec(readFileSync(join(dist, "index.html"), "utf8"))?.[1] ?? "",
);
const app = readdirSync(assets).find((f) => /^App-.*\.js$/.test(f));
if (!entry || !app) {
  console.error("check-size: no build found. Run `pnpm build` first.");
  process.exit(1);
}

const js = new Set();
const todo = [entry, app];
for (let f = todo.pop(); f; f = todo.pop()) {
  if (js.has(f)) continue;
  js.add(f);
  // Static imports only: `import"./a.js"` and `from"./a.js"`, not `import("./a.js")`.
  for (const m of read(f).matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) todo.push(m[1]);
}
/** Style sheets load with the chunk they are named after. */
const names = new Set([...js].map((f) => f.replace(/-.{8}\.js$/, "")));
const css = readdirSync(assets).filter(
  (f) => f.endsWith(".css") && names.has(f.replace(/-.{8}\.css$/, "")),
);

let ok = true;
for (const [what, files] of [
  ["js", [...js]],
  ["css", css],
]) {
  const size = files.reduce((n, f) => n + gzip(f), 0);
  const fits = size <= BUDGET[what];
  ok &&= fits;
  console.log(
    `${fits ? "ok  " : "OVER"} ${what} at start: ${Math.round(size / KB)} KB of ${BUDGET[what] / KB} KB (${files.length} files)`,
  );
  if (!fits || process.argv.includes("--list"))
    for (const f of files.sort((a, b) => gzip(b) - gzip(a)).slice(0, 12))
      console.log(`       ${String(Math.round(gzip(f) / KB)).padStart(4)} KB  ${f}`);
}
process.exit(ok ? 0 : 1);
