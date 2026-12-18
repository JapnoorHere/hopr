/** Dragging a pane by its header: onto a pane's edge to move there, onto its middle to swap,
 *  or up onto the tabs to give it a tab of its own. */
import { sessions } from "$features/terminal/session.svelte";
import { type Box, contains, START_PX, splitSide, zoneOf } from "$features/terminal/tabdrag.svelte";
import type { TerminalSession } from "$features/terminal/terminal-session.svelte";
import type { Side } from "./layout";

type Drop =
  | { kind: "swap"; session: TerminalSession; zone: Box }
  | { kind: "side"; session: TerminalSession; side: Side; zone: Box }
  | { kind: "tab"; zone: Box };

class PaneDrag {
  session = $state<TerminalSession | null>(null);
  drop = $state<Drop | null>(null);

  #at(workspace: Element, x: number, y: number): Drop | null {
    const strip = document.querySelector("[role=tablist]")?.closest("header");
    const bar = strip?.getBoundingClientRect();
    if (bar && contains(bar, x, y)) return { kind: "tab", zone: bar };
    for (const el of workspace.querySelectorAll<HTMLElement>("[data-pane-key]:not(.invisible)")) {
      const box = el.getBoundingClientRect();
      const session = sessions.session(el.dataset.paneKey ?? "");
      if (!session || !contains(box, x, y)) continue;
      if (session === this.session) return null;
      const side = splitSide(box, x, y);
      return side
        ? { kind: "side", session, side, zone: zoneOf(box, side) }
        : { kind: "swap", session, zone: box };
    }
    return null;
  }

  start(e: PointerEvent, session: TerminalSession) {
    const head = e.currentTarget as HTMLElement;
    const workspace = head.closest("[data-tab-workspace]");
    if (e.button !== 0 || !workspace || (e.target as Element).closest("button")) return;
    head.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      if (!this.session && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < START_PX)
        return;
      this.session = session;
      this.drop = this.#at(workspace, m.clientX, m.clientY);
    };
    const stop = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", end);
      head.removeEventListener("lostpointercapture", stop);
      window.removeEventListener("keydown", esc, true);
      this.session = null;
      this.drop = null;
    };
    const end = () => {
      const drop = this.session ? this.drop : null;
      stop();
      if (drop?.kind === "tab") sessions.paneToTab(session);
      else if (drop?.kind === "swap") sessions.swapPanes(session, drop.session);
      else if (drop?.kind === "side") sessions.movePane(session, drop.session, drop.side);
    };
    const esc = (k: KeyboardEvent) => {
      if (k.key !== "Escape" || !this.session) return;
      k.preventDefault();
      k.stopImmediatePropagation();
      stop();
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", end);
    head.addEventListener("lostpointercapture", stop);
    window.addEventListener("keydown", esc, true);
  }
}

export const paneDrag = new PaneDrag();
