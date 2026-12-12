/** How wide people made the file list's columns, per kind of list, kept on this device. */
import { readJson, writeJson } from "$lib/storage";

export type Column = "size" | "modified" | "access";
type Widths = Partial<Record<Column, number>>;

export const MIN_COLUMN = 56;
export const MAX_COLUMN = 280;

export const clampColumn = (px: number) =>
  Math.round(Math.min(MAX_COLUMN, Math.max(MIN_COLUMN, px)));

function parse(v: unknown): Widths {
  if (!v || typeof v !== "object") return {};
  const known = Object.entries(v).filter(
    ([k, n]) => ["size", "modified", "access"].includes(k) && typeof n === "number",
  );
  return Object.fromEntries(known.map(([k, n]) => [k, clampColumn(n)]));
}

class Columns {
  readonly #key: string;
  widths = $state.raw<Widths>({});

  constructor(side: string) {
    this.#key = `hopsh.files.columns.${side}`;
    this.widths = readJson(this.#key, parse, {});
  }

  set(column: Column, px: number) {
    this.widths = { ...this.widths, [column]: clampColumn(px) };
  }

  /** Back to the width it came with. */
  reset(column: Column) {
    const { [column]: _, ...rest } = this.widths;
    this.widths = rest;
    this.save();
  }

  save() {
    writeJson(this.#key, this.widths);
  }

  /** For the list's grid; a column left alone keeps the stylesheet's own width. */
  get style(): string {
    return Object.entries(this.widths)
      .map(([name, px]) => `--w-${name}: ${px}px`)
      .join("; ");
  }
}

export const columns = { local: new Columns("local"), remote: new Columns("remote") };
