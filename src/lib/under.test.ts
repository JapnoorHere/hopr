import { afterEach, expect, it, vi } from "vitest";
import { elementUnder } from "./under";

afterEach(() => vi.restoreAllMocks());

it("looks through the messages in the corner", () => {
  document.body.innerHTML = `<div id="list"></div><div class="toaster"><p id="msg"></p></div>`;
  const get = (id: string) => document.getElementById(id) as HTMLElement;
  document.elementsFromPoint = () => [get("msg"), get("list"), document.body];
  expect(elementUnder(1, 1)?.id).toBe("list");
  document.elementsFromPoint = () => [];
  expect(elementUnder(1, 1)).toBeNull();
});
