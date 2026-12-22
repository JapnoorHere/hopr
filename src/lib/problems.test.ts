import { expect, it } from "vitest";
import { noteProblem, problems } from "./problems";

it("keeps the newest problems, one line each", () => {
  for (let i = 0; i < 50; i++) noteProblem(`failed ${i}\n  at once`);
  noteProblem("   ");
  const all = problems();
  expect(all).toHaveLength(40);
  expect(all.at(-1)).toMatch(/\d\d:\d\d:\d\d {2}failed 49 at once$/);
});
