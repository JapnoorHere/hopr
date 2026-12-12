/** Layout preferences saved per device. Every window follows a change. */
import { readJson, writeJson } from "$lib/storage";

export type RailSide = "left" | "right";

export interface LayoutPrefs {
  railSide: RailSide;
  /** Hidden until the pointer touches that edge of the window. */
  railAutoHide: boolean;
  /** Icons only. (A narrow window shows icons only whatever this says.) */
  railCompact: boolean;
  /** Open terminals as tabs along the top, instead of in the side menu. */
  tabsOnTop: boolean;
  showRecentHosts: boolean;
  /** List the hosts of ~/.ssh/config too. */
  showConfigHosts: boolean;
  /** One click on a host connects. Off: a click selects it and shows its details. */
  connectOnClick: boolean;
}

const KEY = "hopsh.layout";
const DEFAULTS: LayoutPrefs = {
  railSide: "left",
  railAutoHide: false,
  railCompact: false,
  tabsOnTop: false,
  showRecentHosts: false,
  showConfigHosts: true,
  connectOnClick: false,
};

export function parseLayout(raw: unknown): LayoutPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<
    Record<keyof LayoutPrefs, unknown>
  >;
  return {
    railSide: r.railSide === "right" ? "right" : "left",
    railAutoHide: typeof r.railAutoHide === "boolean" ? r.railAutoHide : DEFAULTS.railAutoHide,
    railCompact: r.railCompact === true,
    tabsOnTop: r.tabsOnTop === true,
    showRecentHosts: r.showRecentHosts === true,
    showConfigHosts: r.showConfigHosts !== false,
    connectOnClick: r.connectOnClick === true,
  };
}

class LayoutStore {
  current = $state<LayoutPrefs>(readJson(KEY, parseLayout, DEFAULTS));

  update(patch: Partial<LayoutPrefs>) {
    this.current = parseLayout({ ...this.current, ...patch });
    writeJson(KEY, this.current);
  }

  /** Another window changed it. */
  reload() {
    this.current = readJson(KEY, parseLayout, DEFAULTS);
  }
}

export const layout = new LayoutStore();
