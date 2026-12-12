// Writes src/lib/icons/index.ts: Hopsh's icons, drawn by Lucide (https://lucide.dev, ISC licence).
// To add an icon: add it to ICONS, then run with an unpacked `lucide-static` package:
//   node scripts/make-icons.mjs <lucide-static>/icons
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("pass the icons folder of the lucide-static package");

/** Hopsh's name for an icon → Lucide's. */
const ICONS = {
  AppWindow: "app-window",
  Archive: "archive",
  ArrowClockwise: "rotate-cw",
  ArrowDown: "arrow-down",
  ArrowLeft: "arrow-left",
  ArrowLineRight: "arrow-right-to-line",
  ArrowLineUpRight: "arrow-up-right",
  ArrowRight: "arrow-right",
  ArrowSquareOut: "external-link",
  ArrowUp: "arrow-up",
  ArrowsClockwise: "refresh-cw",
  ArrowsIn: "minimize-2",
  ArrowsLeftRight: "arrow-left-right",
  ArrowsOut: "maximize-2",
  ArrowsOutSimple: "maximize-2",
  Bell: "bell",
  BookmarkSimple: "bookmark",
  BracketsCurly: "braces",
  Broadcast: "radio",
  CaretDown: "chevron-down",
  CaretUpDown: "chevrons-up-down",
  CaretLeft: "chevron-left",
  CaretRight: "chevron-right",
  CaretUp: "chevron-up",
  Certificate: "badge-check",
  Check: "check",
  CheckCircle: "circle-check",
  Circle: "circle",
  CircleNotch: "loader-circle",
  ClipboardText: "clipboard-list",
  ClockCounterClockwise: "history",
  Code: "code-xml",
  CodeSimple: "code",
  Columns: "columns-2",
  Copy: "copy",
  CopySimple: "copy",
  CornersOut: "maximize",
  Cube: "box",
  Desktop: "monitor",
  Disconnect: "log-out",
  DotsThree: "ellipsis",
  DownloadSimple: "download",
  Eraser: "eraser",
  Export: "share",
  Eye: "eye",
  EyeSlash: "eye-off",
  File: "file",
  FileArchive: "file-archive",
  FileArrowUp: "file-up",
  FileAudio: "file-music",
  FileCode: "file-code",
  FileImage: "file-image",
  FileLock: "file-lock",
  FilePdf: "file-text",
  FilePlus: "file-plus",
  FileText: "file-text",
  FileVideo: "file-play",
  FilmStrip: "clapperboard",
  FloppyDisk: "save",
  Folder: "folder",
  FolderOpen: "folder-open",
  FolderPlus: "folder-plus",
  FolderSimple: "folder",
  Gauge: "gauge",
  GearSix: "settings",
  Globe: "globe",
  HardDrives: "server",
  House: "house",
  Info: "info",
  Key: "key-round",
  Keyboard: "keyboard",
  Laptop: "laptop",
  Lightbulb: "lightbulb",
  Lightning: "zap",
  LinkSimple: "link",
  ListBullets: "list",
  ListChecks: "list-checks",
  LockSimple: "lock",
  LockSimpleOpen: "lock-open",
  MagnifyingGlass: "search",
  MagnifyingGlassPlus: "zoom-in",
  Minus: "minus",
  MinusCircle: "circle-minus",
  Moon: "moon",
  PaintBrush: "paintbrush",
  Palette: "palette",
  Password: "rectangle-ellipsis",
  Pause: "pause",
  PencilSimple: "pencil",
  Play: "play",
  PlugsConnected: "plug-zap",
  Plus: "plus",
  Power: "power",
  PushPin: "pin",
  PushPinSimple: "pin",
  Record: "circle-dot",
  Rows: "rows-2",
  Scales: "scale",
  ScanSmiley: "scan-face",
  SelectionAll: "text-select",
  ShareNetwork: "network",
  ShieldCheck: "shield-check",
  Sidebar: "panel-left",
  SidebarSimple: "panel-left",
  SlidersHorizontal: "sliders-horizontal",
  Sparkle: "sparkles",
  SplitHorizontal: "square-split-horizontal",
  Square: "square",
  SquareHalfBottom: "panel-bottom",
  SquareSplitHorizontal: "columns-2",
  SquareSplitVertical: "rows-2",
  SquaresFour: "layout-grid",
  Stack: "layers",
  Star: "star",
  Stop: "square",
  Sun: "sun",
  Swap: "arrow-left-right",
  Table: "table",
  Tabs: "panels-top-left",
  Tag: "tag",
  Terminal: "square-terminal",
  TerminalWindow: "square-terminal",
  Textbox: "text-cursor-input",
  Trash: "trash-2",
  UploadSimple: "upload",
  UserCircle: "circle-user",
  Warning: "triangle-alert",
  WarningCircle: "circle-alert",
  WarningOctagon: "octagon-alert",
  X: "x",
  XCircle: "circle-x",
};
/** Filled in when drawn with weight "fill"; the others only get a heavier line. */
const SOLID = new Set([
  "BookmarkSimple",
  "Pause",
  "Play",
  "PushPin",
  "PushPinSimple",
  "Star",
  "Stop",
]);

const shapes = new Map();
for (const [name, file] of Object.entries(ICONS)) {
  const svg = readFileSync(join(dir, `${file}.svg`), "utf8");
  const shape = svg.slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.indexOf("</svg>"));
  shapes.set(name, shape.replace(/\s*\n\s*/g, "").replaceAll(" />", "/>"));
}

const lines = [...shapes].map(
  ([name, shape]) =>
    `export const ${name} = /* @__PURE__ */ icon(${JSON.stringify(shape).replaceAll('\\"', "'").replace(/^"|"$/g, '"')}${SOLID.has(name) ? ", true" : ""});`,
);
writeFileSync(
  "src/lib/icons/index.ts",
  `/** Hopsh's icons, drawn by Lucide (ISC licence). Made by scripts/make-icons.mjs: don't edit. */
import { icon } from "./icon";

export type { IconProps } from "./icon";

${lines.join("\n")}
`,
);
console.log(`${shapes.size} icons`);
