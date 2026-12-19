/** Follow an event for as long as an effect lives: `$effect(() => follow(events.x(win), cb))`.
 *  `ready` runs once it is subscribed, for things that may have happened before that. */
type Source<T> = { listen: (cb: (e: { payload: T }) => void) => Promise<() => void> };

export function follow<T>(source: Source<T>, cb: (payload: T) => void, ready?: () => void) {
  let stopped = false;
  let stop: (() => void) | undefined;
  void source
    .listen(({ payload }) => cb(payload))
    .then((unlisten) => {
      if (stopped) return unlisten();
      stop = unlisten;
      ready?.();
    });
  return () => {
    stopped = true;
    stop?.();
  };
}
