<script lang="ts">
/** One icon: a thin rounded outline that takes the colour of the text around it. */
import type { IconProps } from "./icon";

let {
  shape,
  solid,
  size = "1em",
  weight = "regular",
  mirrored = false,
  ...rest
}: IconProps & { shape: string; solid: boolean } = $props();
/** Small icons need a slightly heavier line to look like the same set. */
const line = $derived((weight === "regular" ? 1.7 : 2.1) + (Number(size) <= 14 ? 0.25 : 0));
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={solid && weight === "fill" ? "currentColor" : "none"}
  stroke="currentColor"
  stroke-width={line}
  stroke-linecap="round"
  stroke-linejoin="round"
  transform={mirrored ? "scale(-1, 1)" : undefined}
  aria-hidden={rest["aria-label"] ? undefined : "true"}
  role={rest["aria-label"] ? "img" : undefined}
  {...rest}
>
  <!-- Written by scripts/make-icons.mjs, never by a user. -->
  {@html shape}
</svg>
