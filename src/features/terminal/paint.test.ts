import { describe, expect, it } from "vitest";
import { paint } from "./paint";

const seen = (line: string) => paint(line).map((s) => `${s.kind}:${line.slice(s.from, s.to)}`);

describe("paint", () => {
  it("finds what people look for", () => {
    expect(seen(" * Support:  https://ubuntu.com/pro.")).toEqual(["link:https://ubuntu.com/pro"]);
    expect(seen("from 10.0.9.12 to 10.0.3.4:8080")).toEqual([
      "address:10.0.9.12",
      "address:10.0.3.4:8080",
    ]);
    expect(seen("Error: open /etc/nginx/nginx.conf: permission denied")).toEqual([
      "error:Error:",
      "path:/etc/nginx/nginx.conf",
      "error:denied",
    ]);
    expect(seen("warning: slow answer from /api/orders")).toEqual([
      "warning:warning:",
      "path:/api/orders",
    ]);
    expect(seen("Active: active (running)")).toEqual(["good:active"]);
    expect(seen("~/app ./run.sh ../x")).toEqual(["path:~/app", "path:./run.sh", "path:../x"]);
  });

  it("leaves everything else plain", () => {
    for (const line of [
      "On branch main",
      "0 errors, 0 warnings",
      "no errors",
      "version 1.2.3.4.5",
      "999.1.1.1",
      "and/or 12/24 a/b",
      "/",
      "terrors inactive",
      "x".repeat(2001),
    ])
      expect(seen(line), line.slice(0, 40)).toEqual([]);
  });

  it("still sees an error after a number", () => {
    expect(seen("10 errors")).toEqual(["error:errors"]);
  });
});
