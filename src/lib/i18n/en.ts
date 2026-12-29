/**
 * English messages: the source of truth for message keys. `{name}` placeholders are
 * filled by `t()`. Keep messages short and in sentence case (HOPSH_PLAN §10).
 */
export const en = {
  "rail.primary": "Primary",
  "rail.hosts": "Home",
  "rail.files": "Files",
  "rail.history": "History",
  "rail.tunnels": "Tunnels",
  "rail.snippets": "Commands",
  "rail.keys": "Keys",
  "rail.palette": "Search",
  "rail.new": "New connection",
  "rail.open": "Open",
  "rail.more": "More",
  "rail.openMore": "Open something else",
  "rail.lock": "Lock",
  "rail.settings": "Settings",
  "rail.collapse": "Fold the menu",
  "rail.expand": "Unfold the menu",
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
  "settings.hostList": "Server list",
  "settings.showRecentHosts": "Show recent servers",
  "settings.connectOnClick": "One click on a server connects (otherwise it shows its details)",
  "settings.motionHint":
    "System follows your computer's animation setting. Reduced keeps short fades and stops movement.",
  "motion.system": "System",
  "motion.full": "Full",
  "motion.reduced": "Reduced",
  "motion.off": "Off",

  "history.title": "History",
  "history.commands": "Commands",
  "history.connections": "Connections",
  "history.recordings": "Recordings",
  "history.search": "Search commands",
  "history.allHosts": "All servers",
  "history.clear": "Clear history…",
} as const;

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;
