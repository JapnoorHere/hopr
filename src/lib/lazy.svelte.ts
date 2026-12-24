/** Components that load when first shown, so the app starts with less. */
import type { Component } from "svelte";

// biome-ignore lint/suspicious/noExplicitAny: each page declares its own props; `T` keeps them.
type AnyComponent = Component<any>;

export class Lazy<T extends AnyComponent> {
  #view = $state.raw<T>();
  #loading: Promise<void> | null = null;
  #load: () => Promise<{ default: T }>;

  constructor(load: () => Promise<{ default: T }>) {
    this.#load = load;
  }

  /** The component, once it is here. Reading it asks for it. */
  get view(): T | undefined {
    if (!this.#view) void this.fetch();
    return this.#view;
  }

  fetch(): Promise<void> {
    this.#loading ??= this.#load().then(
      (m) => {
        this.#view = m.default;
      },
      (e: unknown) => {
        // The next try starts over.
        this.#loading = null;
        console.error("A page didn't load", e);
      },
    );
    return this.#loading;
  }
}

const idle = () =>
  new Promise<void>((done) => {
    requestIdleCallback(() => done(), { timeout: 2000 });
  });

/** Fetch them one by one while nothing else is going on, so opening one never waits. */
export async function fetchWhenIdle(pages: Iterable<Lazy<AnyComponent>>) {
  for (const page of pages) {
    await idle();
    await page.fetch();
  }
}
