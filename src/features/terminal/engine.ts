import { Lazy } from "$lib/lazy.svelte";

/** The terminal itself (xterm.js and its renderer). The app starts on Hosts, so it is fetched
 *  right after the first page is up, or with the first terminal if that comes sooner. */
export const terminalEngine = new Lazy(() => import("./Terminal.svelte"));
