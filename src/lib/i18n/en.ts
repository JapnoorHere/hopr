/**
 * English messages: the source of truth for message keys. `{name}` placeholders are
 * filled by `t()`. Keep messages short and in sentence case (HOPR_PLAN §10).
 */
export const en = {
  "rail.primary": "Primary",
  "rail.hosts": "Hosts",
  "rail.files": "Files",
  "rail.history": "History",
  "rail.tunnels": "Tunnels",
  "rail.snippets": "Snippets",
  "rail.keys": "Keys",
  "rail.palette": "Command palette",
  "rail.lock": "Lock",
  "rail.settings": "Settings",
  "rail.collapse": "Collapse",
  "rail.expand": "Expand the sidebar",
  "rail.keepShown": "Keep shown",

  "settings.title": "Settings",
  "settings.theme": "Theme",
  "settings.density": "Density",
  "settings.language": "Language",
  "settings.languageHint": "Translations cover the main screens so far; the rest is in English.",
  "settings.languageSystem": "System ({name})",

  "density.compact": "Compact",
  "density.comfortable": "Comfortable",
  "density.spacious": "Spacious",
  "settings.motion": "Motion",
  "settings.hostList": "Host list",
  "settings.showRecentHosts": "Show Recent hosts",
  "settings.connectOnClick": "One click on a host connects (otherwise it shows its details)",
  "settings.motionHint":
    "System follows Windows' animation setting. Reduced keeps short fades and stops movement.",
  "motion.system": "System",
  "motion.full": "Full",
  "motion.reduced": "Reduced",
  "motion.off": "Off",

  "history.title": "History",
  "history.commands": "Commands",
  "history.connections": "Connections",
  "history.recordings": "Recordings",
  "history.search": "Search commands",
  "history.allHosts": "All hosts",
  "history.clear": "Clear history…",
} as const;

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;
