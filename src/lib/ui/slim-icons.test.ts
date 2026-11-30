// @vitest-environment node
import { expect, it } from "vitest";
import { weightsIn } from "../../../scripts/slim-icons";

it("finds the weights an icon is drawn in", () => {
  const used = weightsIn([
    `<script>
import { ArrowLeft, Check, Folder, Star, X } from "phosphor-svelte";
const icons = { folder: Folder };
</script>
<X size={14} onclick={() => go()} /> <Check weight="bold" /> <Star weight={on ? "fill" : "regular"} />
<ArrowLeft size={13} />`,
    `<script>
import {
  X,
} from "phosphor-svelte";
</script>
<X weight="fill" />`,
  ]);
  const weights = (icon: string) => [...(used.get(icon) ?? [])].sort();
  expect(weights("X")).toEqual(["bold", "fill", "regular"]);
  expect(weights("Check")).toEqual(["bold"]);
  expect(weights("ArrowLeft")).toEqual(["regular"]);
  expect(weights("Star")).toEqual(["bold", "fill", "regular"]);
  expect(weights("Folder")).toEqual(["bold", "fill", "regular"]);
});
