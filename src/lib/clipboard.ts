/**
 * Reading the clipboard. In the app it goes through the backend, so the web view never shows
 * its "wants to see text copied to the clipboard" prompt; in a plain browser (vite dev, tests)
 * it falls back to the web API. Empty string when there's no text or it can't be read.
 */
import { commands, inTauri } from "./ipc";
import { isWindows } from "./platform";

/** The web views of macOS and Linux refuse to write the clipboard unless a click just happened:
 *  not after waiting for something, and never for a program in the terminal. The app may. */
export function letAppWriteClipboard() {
  if (!inTauri || isWindows) return;
  Object.defineProperty(navigator.clipboard, "writeText", {
    value: async (text: string) => {
      const r = await commands.clipboardWriteText(text);
      if (r.status === "error") throw new Error(r.error.message);
    },
  });
}

export async function readClipboard(): Promise<string> {
  if (inTauri) {
    const r = await commands.clipboardReadText();
    return r.status === "ok" ? r.data : "";
  }
  return navigator.clipboard.readText().catch(() => "");
}
