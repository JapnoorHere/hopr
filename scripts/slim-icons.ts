import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

/**
 * Every Phosphor icon is a component of its own with its shape in six weights. While building,
 * each icon becomes just the shapes Hopr draws, in one shared component
 * (src/lib/ui/PhosphorIcon.svelte). That halves the JavaScript the icons cost at start.
 */
const SRC = fileURLToPath(new URL("../src", import.meta.url));
const SHARED = join(SRC, "lib/ui/PhosphorIcon.svelte");
const ALL = ["regular", "fill", "bold"];

/** The weights each icon is drawn in. An icon handed around as a value can be drawn in any. */
export function weightsIn(files: Iterable<string>): Map<string, Set<string>> {
  const used = new Map<string, Set<string>>();
  const add = (icon: string, weights: string[]) => {
    const set = used.get(icon) ?? new Set();
    for (const w of weights) set.add(w);
    used.set(icon, set);
  };
  for (const text of files) {
    const from = /import \{([^}]*)\} from "phosphor-svelte";/g;
    const names = [...text.matchAll(from)].flatMap((m) => (m[1] ?? "").match(/\w+/g) ?? []);
    const body = text.replace(from, "");
    for (const name of names) {
      let rest = body;
      // A computed weight counts as every weight, and so does a tag cut short at a `=>`.
      for (const [tag, attrs = ""] of body.matchAll(new RegExp(`<${name}\\b([^>]*)`, "g"))) {
        const fixed = /\bweight="(\w+)"/.exec(attrs)?.[1];
        add(name, /\bweight=\{|\{\.\.\.|=$/.test(attrs) ? ALL : [fixed ?? "regular"]);
        rest = rest.replace(tag, "");
      }
      if (new RegExp(`\\b${name}\\b`).test(rest)) add(name, ALL);
    }
  }
  return used;
}

function* sources(): Iterable<string> {
  for (const f of readdirSync(SRC, { recursive: true, encoding: "utf8" }))
    if (/\.(svelte|ts)$/.test(f)) yield readFileSync(join(SRC, f), "utf8");
}

export function slimIcons(): Plugin {
  let used = new Map<string, Set<string>>();
  return {
    name: "hopr:slim-icons",
    enforce: "pre",
    buildStart() {
      used = weightsIn(sources());
    },
    transform(code, id) {
      const file = id.split("?")[0] ?? "";
      if (!id.includes("phosphor-svelte") || !file.endsWith(".svelte")) return;
      const weights = used.get(basename(file, ".svelte"));
      // Icons Hopr doesn't have are dropped from the build anyway.
      if (!weights) return;
      const shapes: Record<string, string> = {};
      for (const m of code.matchAll(/if weight === "(\w+)"\}([\s\S]*?)(?=\{:else)/g)) {
        const [, weight = "", shape = ""] = m;
        if (weights.has(weight)) shapes[weight] = shape.trim();
      }
      // A new version of the icons that looks different should stop the build, not draw nothing.
      for (const w of weights) if (!shapes[w]) throw new Error(`slim-icons: no ${w} in ${id}`);
      return {
        code: `<script>
import PhosphorIcon from ${JSON.stringify(SHARED.replaceAll("\\", "/"))};
let props = $props();
const shapes = ${JSON.stringify(shapes).replaceAll("</", "<\\/")};
</script>
<PhosphorIcon {...props} {shapes} />`,
        map: null,
      };
    },
  };
}
