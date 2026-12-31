/** The Settings sections, in order. `keywords` lets search find one by words it doesn't show. */
import {
  Archive,
  ArrowsClockwise,
  ClockCounterClockwise,
  FolderSimple,
  Info,
  Keyboard,
  Palette,
  ShieldCheck,
  SlidersHorizontal,
  SquaresFour,
  TerminalWindow,
  UserCircle,
} from "$lib/icons";

export const SECTIONS = [
  {
    id: "general",
    label: "General",
    about:
      "How Hopsh starts, where your terminals and the menu are, and opening it from elsewhere.",
    icon: SlidersHorizontal,
    keywords:
      "language sidebar side menu tabs top tray startup close quick terminal hotkey explorer right click command line hopsh ssh server list recent",
  },
  {
    id: "appearance",
    label: "Appearance",
    about: "The colours of Hopsh and its terminals, spacing and motion.",
    icon: Palette,
    keywords:
      "theme dark light colour color custom terminal palette ansi density motion animation contrast own profile system",
  },
  {
    id: "terminal",
    label: "Terminal",
    about: "Text, cursor, shells, and how copy and paste behave.",
    icon: TerminalWindow,
    keywords:
      "font size cursor scrollback copy paste bell blocks shell start folder default restore text right click pictures",
  },
  {
    id: "keyboard",
    label: "Keyboard",
    about: "The shortcuts for everything Hopsh does.",
    icon: Keyboard,
    keywords: "shortcuts keys bindings hotkeys",
  },
  {
    id: "workspaces",
    label: "Workspaces",
    about: "Layouts of tabs and splits you can open again.",
    icon: SquaresFour,
    keywords: "layout tabs restore session",
  },
  {
    id: "transfers",
    label: "Files & transfers",
    about: "Where files go, what opens them, and how fast they move.",
    icon: FolderSimple,
    keywords: "sftp upload download folder editor speed limit parallel",
  },
  {
    id: "history",
    label: "History & recording",
    about: "What Hopsh remembers of your terminals.",
    icon: ClockCounterClockwise,
    keywords: "commands recording shell integration exclude notify clear",
  },
  {
    id: "profiles",
    label: "Profiles",
    about: "Separate vaults on this computer, such as Work and Home.",
    icon: UserCircle,
    keywords: "profile switch separate vault account picker startup",
  },
  {
    id: "sync",
    label: "Sync",
    about: "The same servers, keys and saved commands on every computer.",
    icon: ArrowsClockwise,
    keywords: "devices folder onedrive dropbox passphrase",
  },
  {
    id: "security",
    label: "Security",
    about: "When Hopsh locks, your password, and what happened.",
    icon: ShieldCheck,
    keywords:
      "vault lock master password profiles recovery key clipboard remember device audit log",
  },
  {
    id: "backups",
    label: "Backups",
    about: "Copies of your vault, and your settings as a file.",
    icon: Archive,
    keywords: "restore export import settings file",
  },
  {
    id: "about",
    label: "About & updates",
    about: "Version, what's new, and help.",
    icon: Info,
    keywords: "update version licence license report problem bug",
  },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

export const isSection = (id: string | null): id is SectionId => SECTIONS.some((s) => s.id === id);
