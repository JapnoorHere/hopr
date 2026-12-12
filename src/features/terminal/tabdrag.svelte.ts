/**
 * Dragging a tab, like a browser: along the strip it reorders; down onto a pane it drops
 * beside that pane as a split; out of the window it moves to the Hopsh window whose tab bar
 * is under the pointer, or to a new window there.
 */
import { flushSync } from "svelte";
import { type Side, sideAt } from "$features/workspace/layout";
import { commands } from "$lib/ipc";
import { sessions, type Tab } from "./session.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

/** Pointer travel before a press becomes a drag (a click stays a click). */
export const START_PX = 6;
/** How far above or below the strip the pointer can stray while still reordering. */
const STRIP_SLACK = 8;
/** The outer quarter of a visible terminal pane forms its split targets. */
const EDGE = 0.25;

/** Where a drop lands, as screen geometry for the drop preview. */
export type DropTarget =
  | { kind: "strip" }
  | { kind: "pane"; session: TerminalSession; side: Side; zone: Box }
  | { kind: "outside" }
  | { kind: "new-window"; zone: Box }
  | { kind: "none" };

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A small window's outline in the middle of an area: a drop there opens a new window. */
export function newWindowZone(area: Box): Box {
  const width = Math.min(320, area.width * 0.45);
  const height = Math.min(200, area.height * 0.45);
  return {
    left: area.left + (area.width - width) / 2,
    top: area.top + (area.height - height) / 2,
    width,
    height,
  };
}

export function contains(box: Box, x: number, y: number): boolean {
  return x >= box.left && y >= box.top && x < box.left + box.width && y < box.top + box.height;
}

export function splitSide(box: Box, x: number, y: number): Side | null {
  if (!contains(box, x, y)) return null;
  const fx = (x - box.left) / box.width;
  const fy = (y - box.top) / box.height;
  return Math.min(fx, 1 - fx, fy, 1 - fy) <= EDGE ? sideAt(fx, fy) : null;
}

/** The half of a pane a drop on `side` takes. */
export function zoneOf(r: Box, side: Side): Box {
  const halfW = r.width / 2;
  const halfH = r.height / 2;
  switch (side) {
    case "left":
      return { left: r.left, top: r.top, width: halfW, height: r.height };
    case "right":
      return { left: r.left + halfW, top: r.top, width: halfW, height: r.height };
    case "top":
      return { left: r.left, top: r.top, width: r.width, height: halfH };
    case "bottom":
      return { left: r.left, top: r.top + halfH, width: r.width, height: halfH };
  }
}

/** Where tab `dragged` would move in the strip, from the pointer and the other tabs' centres. */
export function stripIndex(x: number, centres: number[]): number {
  return centres.filter((c) => c < x).length;
}

class TabDrag {
  tab = $state<Tab | null>(null);
  /** The dragged tab's name, for the chip that follows the pointer. */
  label = $state("");
  x = $state(0);
  y = $state(0);
  target = $state<DropTarget>({ kind: "strip" });
  #initialKey: string | null = null;

  begin(tab: Tab, label: string) {
    this.tab = tab;
    this.label = label;
    this.target = { kind: "strip" };
    this.#initialKey = sessions.activeKey;
  }

  #restoreSelection() {
    if (this.#initialKey && sessions.tabs.some((tab) => tab.key === this.#initialKey)) {
      sessions.activate(this.#initialKey);
    }
  }

  #terminalDestination(dragged: Tab): Tab | undefined {
    const initial = sessions.sessionTabs.find(
      (tab) => tab.key === this.#initialKey && tab !== dragged && !tab.moving,
    );
    if (initial) return initial;
    const index = sessions.tabs.indexOf(dragged);
    const eligible = (tab: Tab) => !tab.isHome && !tab.moving;
    return (
      sessions.tabs.slice(0, index).reverse().find(eligible) ??
      sessions.tabs.slice(index + 1).find(eligible)
    );
  }

  /** `strip` is where the tabs are: along the top, or (`vertical`) at one side. */
  update(e: PointerEvent, strip: DOMRect, vertical: boolean, canLeave: boolean) {
    const { clientX: x, clientY: y } = e;
    this.x = x;
    this.y = y;
    const tab = this.tab;
    if (!tab) return;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) {
      this.target = canLeave ? { kind: "outside" } : { kind: "none" };
      return;
    }
    const along = vertical ? x : y;
    const [from, to] = vertical ? [strip.left, strip.right] : [strip.top, strip.bottom];
    if (along >= from - STRIP_SLACK && along <= to + STRIP_SLACK) {
      this.#restoreSelection();
      this.target = { kind: "strip" };
      return;
    }
    const destination = tab.isHome ? undefined : this.#terminalDestination(tab);
    if (destination && sessions.activeKey !== destination.key) {
      flushSync(() => sessions.activate(destination.key));
    }
    const right = vertical && strip.left > innerWidth / 2;
    const page = {
      left: vertical && !right ? strip.right : 0,
      top: vertical ? 0 : strip.bottom,
      width: vertical ? innerWidth - strip.width : innerWidth,
      height: vertical ? innerHeight : innerHeight - strip.bottom,
    };
    this.target =
      (destination && this.#paneAt(destination, x, y, canLeave)) ??
      (canLeave ? { kind: "new-window", zone: newWindowZone(page) } : { kind: "none" });
  }

  /** A pane's edges split it; its middle opens a new window. */
  #paneAt(tab: Tab, x: number, y: number, canLeave: boolean): DropTarget | undefined {
    const workspace = document.querySelector(`[data-tab-workspace="${tab.key}"]`);
    for (const el of workspace?.querySelectorAll<HTMLElement>("[data-pane-key]:not(.invisible)") ??
      []) {
      const session = sessions.session(el.dataset.paneKey ?? "");
      const rect = el.getBoundingClientRect();
      const side = splitSide(rect, x, y);
      if (session && side) return { kind: "pane", session, side, zone: zoneOf(rect, side) };
      if (canLeave && contains(rect, x, y))
        return { kind: "new-window", zone: newWindowZone(rect) };
    }
    return undefined;
  }

  async drop(client: { x: number; y: number }) {
    const { tab, target } = this;
    if (target.kind !== "pane") this.#restoreSelection();
    this.tab = null;
    if (!tab) return;
    if (target.kind === "pane") sessions.mergeInto(tab, target.session, target.side);
    else if (target.kind === "new-window" || target.kind === "outside") {
      const moved = await sessions.dropOutside(tab, client.x, client.y);
      // Couldn't move (still connecting): the window waiting for it goes away.
      if (!moved) await commands.windowDragEnd(true);
    }
  }

  cancel() {
    this.#restoreSelection();
    this.tab = null;
  }
}

export const tabDrag = new TabDrag();
