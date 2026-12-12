/**
 * While part of the window slides (the side menu, the broadcast bar), terminals keep their size
 * and fit once at the end: wrapping all their text again at every step stutters, and the program
 * inside would be told of sizes that are gone a moment later.
 */

/** A slide whose end never comes (its element went away) counts as over after this. */
const LONGEST_MS = 1000;

class Steady {
  #moving = $state<string[]>([]);
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();

  /** Something that takes room from the terminals is sliding. */
  get on(): boolean {
    return this.#moving.length > 0;
  }

  start(name: string) {
    clearTimeout(this.#timers.get(name));
    this.#timers.set(
      name,
      setTimeout(() => this.end(name), LONGEST_MS),
    );
    if (!this.#moving.includes(name)) this.#moving = [...this.#moving, name];
  }

  end(name: string) {
    clearTimeout(this.#timers.get(name));
    this.#timers.delete(name);
    if (this.#moving.includes(name)) this.#moving = this.#moving.filter((n) => n !== name);
  }
}

export const steady = new Steady();

/** For an element whose width slides: terminals hold still from its first step to its last. */
export function slidesWidth(node: HTMLElement, name: string) {
  const sliding = () =>
    node
      .getAnimations()
      .some(
        (a) =>
          a instanceof CSSTransition &&
          a.transitionProperty === "width" &&
          a.playState !== "finished",
      );
  // Turned back halfway, the old slide is cancelled after the new one began: look, don't count.
  const look = (e: TransitionEvent) => {
    if (e.target !== node || e.propertyName !== "width") return;
    if (sliding()) steady.start(name);
    else steady.end(name);
  };
  const events = ["transitionrun", "transitionend", "transitioncancel"] as const;
  for (const e of events) node.addEventListener(e, look);
  return {
    destroy() {
      for (const e of events) node.removeEventListener(e, look);
      steady.end(name);
    },
  };
}
