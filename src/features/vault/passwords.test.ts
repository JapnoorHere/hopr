import { expect, it } from "vitest";
import type { Profile } from "$lib/ipc";
import { nameList } from "./passwords.svelte";

const p = (id: string, name: string): Profile => ({ id, name, createdAt: 0 });

it("names profiles the way a sentence does", () => {
  const all = [p("default", ""), p("a", "Work"), p("b", "Lab")];
  expect(nameList([])).toBe("");
  expect(nameList(all.slice(0, 1))).toBe("Personal");
  expect(nameList(all.slice(0, 2))).toBe("Personal and Work");
  expect(nameList(all)).toBe("Personal, Work and Lab");
});
