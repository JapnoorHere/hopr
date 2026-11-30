<script lang="ts">
/**
 * One Phosphor icon. Only the finished app uses this: the build puts every icon's shapes in
 * here (scripts/slim-icons.ts). It takes and draws what the original components do.
 */
import type { IconComponentProps, IconWeight } from "phosphor-svelte";

let {
  shapes,
  weight = "regular",
  color = "currentColor",
  size = "1em",
  mirrored = false,
  children,
  ...rest
}: IconComponentProps & { shapes: Partial<Record<IconWeight, string>> } = $props();
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  role="img"
  width={size}
  height={size}
  fill={color}
  transform={mirrored ? "scale(-1, 1)" : undefined}
  viewBox="0 0 256 256"
  {...rest}
>
  {@render children?.()}
  <!-- The shapes come from the icon package, at build time. -->
  {@html shapes[weight] ?? shapes.regular ?? ""}
</svg>
