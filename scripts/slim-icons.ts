import type { Plugin } from "vite";

/**
 * Every Phosphor icon carries its shape in six weights. Hopr draws three of them, so the
 * others are cut out while building: about a quarter of the app's JavaScript.
 */
const UNUSED = /\{:else if weight === "(?:duotone|light|thin)"\}[\s\S]*?(?=\{:else)/g;

export function slimIcons(): Plugin {
  return {
    name: "hopr:slim-icons",
    enforce: "pre",
    transform(code, id) {
      if (!id.includes("phosphor-svelte") || !id.split("?")[0]?.endsWith(".svelte")) return;
      return { code: code.replace(UNUSED, ""), map: null };
    },
  };
}
