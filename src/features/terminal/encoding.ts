/**
 * Terminals speak UTF-8; some servers and devices don't. Turns their output into UTF-8 and what
 * is typed back into their encoding, using the browser's own decoders.
 */

export const ENCODINGS: { id: string; label: string }[] = [
  { id: "", label: "UTF-8" },
  { id: "windows-1252", label: "Western (Windows-1252)" },
  { id: "iso-8859-15", label: "Western (ISO 8859-15)" },
  { id: "windows-1250", label: "Central European (Windows-1250)" },
  { id: "iso-8859-2", label: "Central European (ISO 8859-2)" },
  { id: "windows-1251", label: "Cyrillic (Windows-1251)" },
  { id: "koi8-r", label: "Cyrillic (KOI8-R)" },
  { id: "windows-1253", label: "Greek (Windows-1253)" },
  { id: "windows-1254", label: "Turkish (Windows-1254)" },
  { id: "gb18030", label: "Chinese, simplified (GB18030)" },
  { id: "big5", label: "Chinese, traditional (Big5)" },
  { id: "shift_jis", label: "Japanese (Shift_JIS)" },
  { id: "euc-jp", label: "Japanese (EUC-JP)" },
  { id: "euc-kr", label: "Korean (EUC-KR)" },
];

export interface Transcoder {
  /** Their bytes to UTF-8. Characters split over two chunks are put together. */
  output(chunk: Uint8Array): Uint8Array;
  /** UTF-8 to their bytes; characters they don't have become "?". */
  input(data: Uint8Array): Uint8Array;
}

const tables = new Map<string, Map<string, number[]>>();

/** Character → bytes, found by decoding every one- and two-byte sequence once. */
function table(name: string): Map<string, number[]> {
  const known = tables.get(name);
  if (known) return known;
  const map = new Map<string, number[]>();
  const dec = new TextDecoder(name);
  const lead: number[] = [];
  for (let a = 0x80; a < 0x100; a++) {
    const s = dec.decode(Uint8Array.of(a));
    if (s.length === 1 && s !== "\ufffd") map.set(s, [a]);
    else lead.push(a);
  }
  const pair = new Uint8Array(2);
  for (const a of lead) {
    pair[0] = a;
    for (let b = 0x40; b < 0x100; b++) {
      pair[1] = b;
      const s = dec.decode(pair);
      // One character, not a broken one followed by a plain one.
      if ([...s].length === 1 && s !== "\ufffd" && !map.has(s)) map.set(s, [a, b]);
    }
  }
  tables.set(name, map);
  return map;
}

/** Null for UTF-8 (nothing to do) and for names no decoder knows. */
export function transcoder(name: string | null | undefined): Transcoder | null {
  if (!name) return null;
  let dec: TextDecoder;
  try {
    dec = new TextDecoder(name);
  } catch {
    return null;
  }
  if (dec.encoding === "utf-8") return null;
  const utf8 = new TextEncoder();
  const typed = new TextDecoder();
  return {
    output: (chunk) => utf8.encode(dec.decode(chunk, { stream: true })),
    input(data) {
      if (data.every((b) => b < 0x80)) return data;
      const map = table(name);
      const out: number[] = [];
      for (const ch of typed.decode(data)) {
        const code = ch.codePointAt(0) ?? 63;
        if (code < 0x80) out.push(code);
        else out.push(...(map.get(ch) ?? [63]));
      }
      return Uint8Array.from(out);
    },
  };
}
