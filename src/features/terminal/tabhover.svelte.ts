/** When a tab's card shows: after a short rest on a tab, then at once on its neighbours. */
import type { Tab } from "./session.svelte";

const REST_MS = 500;
/** Coming back within this time doesn't wait again. */
const WARM_MS = 300;

export class TabHover {
  shown = $state.raw<{ tab: Tab; anchor: HTMLElement } | null>(null);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #hiddenAt = Number.NEGATIVE_INFINITY;

  enter(tab: Tab, anchor: HTMLElement) {
    clearTimeout(this.#timer);
    const show = () => {
      this.shown = { tab, anchor };
    };
    if (this.shown || performance.now() - this.#hiddenAt < WARM_MS) show();
    else this.#timer = setTimeout(show, REST_MS);
  }

  leave() {
    clearTimeout(this.#timer);
    if (this.shown) this.#hiddenAt = performance.now();
    this.shown = null;
  }

  /** Pressed, dragged, or a menu opened: the next one waits its full time. */
  dismiss() {
    this.leave();
    this.#hiddenAt = Number.NEGATIVE_INFINITY;
  }
}
