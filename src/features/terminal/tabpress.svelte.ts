/**
 * Where a window keeps its tabs: a strip along the top, or the list in the side menu. Pressing a
 * tab there can turn into a drag (reorder, split, move to a window), and tabs dragged from other
 * windows are taken in.
 */
import { getCurrentWindow } from "@tauri-apps/api/window";
import { fullscreen } from "$lib/fullscreen.svelte";
import { commands, events, inTauri } from "$lib/ipc";
import { follow } from "$lib/ipc/listen";
import { isQuickWindow, isTornOffWindow } from "$lib/window";
import { NativeTabDrag } from "./native-tab-drag";
import { sessions, type Tab } from "./session.svelte";
import { START_PX, stripIndex, tabDrag } from "./tabdrag.svelte";

interface Options {
  /** The element a tab can be dragged along, and dropped on. */
  area: () => HTMLElement | undefined;
  /** One below the other, rather than side by side. */
  vertical: boolean;
  /** Offer moving tabs to other windows. */
  tearOff: () => boolean;
}

export class TabPress {
  /** A tab whose drag just ended: the click that follows it doesn't count. */
  #dragged: string | null = null;
  #abandon: (() => void) | null = null;
  #settling = false;

  constructor(private readonly o: Options) {}

  /** The place in the window's tabs that a point is at, among all but `but`. */
  placeAt(x: number, y: number, but?: Tab): number {
    const keys: string[] = [];
    const centres: number[] = [];
    for (const el of this.o.area()?.querySelectorAll<HTMLElement>("[data-tab]") ?? []) {
      if (!el.dataset.tab || el.dataset.tab === but?.key) continue;
      const r = el.getBoundingClientRect();
      keys.push(el.dataset.tab);
      centres.push(this.o.vertical ? r.top + r.height / 2 : r.left + r.width / 2);
    }
    const next = keys[stripIndex(this.o.vertical ? y : x, centres)];
    // The list leaves out Home, so count in the window's own tabs.
    const all = sessions.tabs.filter((t) => t !== but);
    const at = next ? all.findIndex((t) => t.key === next) : -1;
    return at < 0 ? all.length : at;
  }

  /** Whether a click on this tab is one (and not the end of a drag). */
  clicked(tab: Tab, e: MouseEvent): boolean {
    return e.detail === 0 || this.#dragged !== tab.key;
  }

  stop() {
    this.#abandon?.();
  }

  /** Press on a tab: past a few pixels it becomes a drag. */
  press(e: PointerEvent, tab: Tab, label: string) {
    const area = this.o.area();
    const from = e.target as HTMLElement;
    if (this.#settling || this.#abandon || tab.moving || e.button !== 0) return;
    if (!area || from.closest(".close")) return;
    const el = (from.closest("button") ?? e.currentTarget) as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const canLeave = inTauri && this.o.tearOff();
    const start = { x: e.clientX, y: e.clientY };
    const floating = isTornOffWindow && sessions.tabs.length === 1 && !fullscreen.on;
    const native = canLeave ? new NativeTabDrag(start, label, floating) : null;
    let tracking = false;
    let dragging = false;
    let prepared = false;
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      if (!dragging) {
        if (Math.hypot(m.clientX - start.x, m.clientY - start.y) < START_PX) return;
        dragging = true;
        if (!native?.floating) tabDrag.begin(tab, label);
      }
      if (!native?.floating) {
        tabDrag.update(m, area.getBoundingClientRect(), this.o.vertical, canLeave);
        if (tabDrag.target.kind === "strip")
          sessions.moveTab(tab, this.placeAt(m.clientX, m.clientY, tab));
      }
      if (native && !floating && !prepared && !isQuickWindow && tabDrag.target.kind !== "strip") {
        prepared = true;
        void commands.windowPrepare().catch(() => undefined);
      }
      const next = floating || tabDrag.target.kind === "outside";
      if (next || tracking) native?.update(m, next);
      tracking = next;
    };
    const done = () => {
      this.#abandon = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", onEscape, true);
      window.removeEventListener("blur", windowBlur);
      el.removeEventListener("lostpointercapture", abandon);
      const was = dragging;
      dragging = false;
      return was;
    };
    const end = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId || !done()) return;
      this.#dragged = tab.key;
      setTimeout(() => {
        this.#dragged = null;
      }, 0);
      if (u.type === "pointercancel") {
        tabDrag.cancel();
        void native?.cancel().catch(() => undefined);
        return;
      }
      if (!native?.floating)
        tabDrag.update(u, area.getBoundingClientRect(), this.o.vertical, canLeave);
      const outside = floating || tabDrag.target.kind === "outside";
      if (native && (outside || tracking)) {
        this.#settling = true;
        void native
          .finish(u, outside)
          .then(async (target) => {
            if (target) {
              tabDrag.cancel();
              await sessions.sendTo(tab, target);
              return;
            }
            if (!native.floating) await tabDrag.drop({ x: u.clientX, y: u.clientY });
          })
          .catch(() => tabDrag.cancel())
          .finally(() => {
            this.#settling = false;
          });
      } else {
        void tabDrag.drop({ x: u.clientX, y: u.clientY });
      }
    };
    // Windows took the mouse away (focus moved, Alt+Tab) without a release: put the tab back
    // rather than leave the drag hanging. A normal release reaches `end` first.
    const abandon = () => {
      if (done()) {
        tabDrag.cancel();
        void native?.cancel().catch(() => undefined);
      }
    };
    const windowBlur = (b: FocusEvent) => {
      if (b.target === window) abandon();
    };
    const onEscape = (k: KeyboardEvent) => {
      if (k.key !== "Escape" || !dragging) return;
      k.preventDefault();
      k.stopPropagation();
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      abandon();
    };
    this.#abandon = abandon;
    // On the window: a quick real-mouse flick leaves the tab before the drag starts.
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", onEscape, true);
    window.addEventListener("blur", windowBlur);
    el.addEventListener("lostpointercapture", abandon);
  }
}

/** The place that takes tabs right now (it can move between the side menu and the top). */
let taking: HTMLElement | null = null;

/** Take tabs dragged from other windows anywhere on `area`. Returns how to stop. */
export function takeTabs(area: HTMLElement, press: TabPress): () => void {
  if (!inTauri) return () => undefined;
  taking = area;
  const register = () => {
    if (taking !== area) return;
    const { left, top, width, height } = area.getBoundingClientRect();
    const single = isTornOffWindow && sessions.tabs.length === 1;
    // Slid out of sight, the window's top edge takes them instead.
    const bar =
      left + width <= 0 || left >= innerWidth
        ? { left: 0, top: 0, width: innerWidth, height: 48, single }
        : { left: Math.max(0, left), top: Math.max(0, top), width, height, single };
    void commands.windowDragBar(bar).catch(() => undefined);
  };
  const observer = new ResizeObserver(register);
  observer.observe(area);
  area.addEventListener("transitionend", register);
  register();
  let from: string | null = null;
  const unfollow = follow(events.tabAttachPreviewEvent(getCurrentWindow()), (p) => {
    if (p.title !== null) {
      from = p.source;
      sessions.hold({ at: press.placeAt(p.x ?? 0, p.y ?? 0), title: p.title });
    } else if (from === p.source) {
      from = null;
      sessions.hold(null);
    }
  });
  return () => {
    observer.disconnect();
    area.removeEventListener("transitionend", register);
    unfollow();
    if (taking !== area) return;
    taking = null;
    void commands.windowDragBar(null).catch(() => undefined);
  };
}
