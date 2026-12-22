/** One line of a file list, the same for this computer and a server. */
import {
  Cube,
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileLock,
  FilePdf,
  FileText,
  FileVideo,
  Folder,
  GearSix,
  LinkSimple,
} from "phosphor-svelte";
import type { LocalEntry, RemoteEntry } from "$lib/ipc";

export interface FileRow {
  name: string;
  path: string;
  kind: "dir" | "file" | "link" | "other";
  size: number;
  /** Unix seconds. */
  modified: number | null;
  /** Permission bits; none for this computer. */
  mode: number | null;
  owner: string | null;
  group: string | null;
}

export const fromRemote = (e: RemoteEntry): FileRow => ({ ...e });

export const fromLocal = (e: LocalEntry): FileRow => ({
  name: e.name,
  path: e.path,
  kind: e.dir ? "dir" : "file",
  size: e.size,
  modified: e.modified,
  mode: null,
  owner: null,
  group: null,
});

const BY_NAME: [RegExp, typeof File][] = [
  [/\.(zip|gz|tgz|bz2|xz|zst|7z|rar|tar)$/i, FileArchive],
  [/\.(png|jpe?g|gif|webp|bmp|svg|ico|avif|heic)$/i, FileImage],
  [/\.(mp4|mkv|mov|webm|avi)$/i, FileVideo],
  [/\.(mp3|wav|flac|ogg|m4a)$/i, FileAudio],
  [/\.pdf$/i, FilePdf],
  [/\.(pem|key|crt|cer|pfx|p12|ppk|pub)$|^id_(rsa|ed25519|ecdsa)/i, FileLock],
  [/\.(conf|cfg|ini|ya?ml|toml|env|service|properties)$|^\.env|^\.[\w-]+rc$|^config$/i, GearSix],
  [
    /\.(js|ts|tsx|jsx|svelte|vue|py|rb|rs|go|java|kt|c|h|cpp|cs|php|sh|bash|zsh|ps1|sql|html?|css|json|xml|lua)$|^(Dockerfile|Makefile)$/i,
    FileCode,
  ],
  [/\.(txt|md|log|csv|rst)$|^(README|LICENSE)/i, FileText],
  [/\.(exe|msi|deb|rpm|appimage|dll|so|bin|iso|img)$/i, Cube],
];

export function fileIcon(row: Pick<FileRow, "name" | "kind">): typeof File {
  if (row.kind === "dir") return Folder;
  if (row.kind === "link") return LinkSimple;
  return BY_NAME.find(([p]) => p.test(row.name))?.[1] ?? File;
}
