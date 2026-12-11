import { describe, expect, it } from "vitest";
import { initials } from "./avatar";

describe("initials", () => {
  it.each([
    ["Yelo Beta", "YB"],
    ["Yelo Beta 2", "Y2"],
    ["web-01", "W1"],
    ["production", "PR"],
    ["52.56.57.137", "52"],
    ["सर्वर", "सर"],
    ["  ", "?"],
    ["x", "X"],
  ])("%s is %s", (name, short) => {
    expect(initials(name)).toBe(short);
  });
});
