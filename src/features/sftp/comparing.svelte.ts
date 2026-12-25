/** Comparing the two panes of the Transfer view: on or off, and what it finds. */
import { compare } from "./compare";
import { files } from "./files.svelte";
import { filterEntries } from "./format";
import { local } from "./local.svelte";

class Comparing {
  #on = $state(false);
  onlyDifferent = $state(false);

  get on() {
    return this.#on;
  }
  set on(on: boolean) {
    this.#on = on;
    if (!on) this.onlyDifferent = false;
  }

  readonly result = $derived(
    this.#on && local.cwd && files.cwd
      ? compare(
          filterEntries(local.rows, local.showHidden, ""),
          filterEntries(files.rows, files.showHidden, ""),
        )
      : null,
  );
}

export const comparing = new Comparing();
