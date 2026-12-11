import { describe, expect, it } from "vitest";
import type { SessionState } from "$lib/ipc";
import {
  advance,
  linkState,
  nodeState,
  pathPart,
  START,
  stageLabel,
  stepState,
  stopsOf,
} from "./connect";

const run = (states: SessionState[]) => states.reduce(advance, START);

describe("connecting card model", () => {
  it("follows one hop from reaching to ready", () => {
    let p = run([{ kind: "connecting", hop: 1, total: 1 }]);
    expect(p.stage).toBe("reach");
    expect(linkState(p, 1)).toBe("active");
    expect(nodeState(p, 1)).toBe("idle");
    expect(stageLabel(p, ["prod-db"])).toBe("Reaching prod-db");

    p = advance(p, { kind: "handshaking", hop: 1, total: 1, rttMs: 38 });
    expect(p.rtts).toEqual([38]);
    expect(linkState(p, 1)).toBe("done");
    expect(nodeState(p, 1)).toBe("active");

    p = advance(p, { kind: "authenticating", method: "publickey" });
    expect(stageLabel(p, ["prod-db"])).toBe("Logging in with your key");
    expect(stepState(p, ["secure"])).toBe("done");
    expect(stepState(p, ["login"])).toBe("active");

    p = advance(p, { kind: "opening_shell" });
    expect(stageLabel(p, ["prod-db"])).toBe("Opening a shell");
    p = advance(p, { kind: "ready" });
    expect(nodeState(p, 1)).toBe("done");
    expect(stepState(p, ["ready"])).toBe("done");
  });

  it("walks a jump chain and keeps each hop's round trip", () => {
    const p = run([
      { kind: "connecting", hop: 1, total: 2 },
      { kind: "handshaking", hop: 1, total: 2, rttMs: 20 },
      { kind: "authenticating", method: "agent" },
      { kind: "connecting", hop: 2, total: 2 },
    ]);
    expect(p.rtts).toEqual([20, null]);
    expect(nodeState(p, 1)).toBe("done");
    expect(linkState(p, 2)).toBe("active");
    expect(stageLabel(p, ["bastion", "app"])).toBe("Reaching app through bastion");
    // Steps follow the hop in progress: hop 2 starts over at Reach.
    expect(stepState(p, ["reach"])).toBe("active");
    expect(stepState(p, ["secure"])).toBe("idle");
  });

  it("marks where a failure happened", () => {
    const network = run([
      { kind: "connecting", hop: 1, total: 1 },
      {
        kind: "failed",
        error: { code: "connect_failed", message: "No route", detail: null, retryable: true },
      },
    ]);
    expect(linkState(network, 1)).toBe("broken");
    expect(nodeState(network, 1)).toBe("idle");

    const login = run([
      { kind: "connecting", hop: 1, total: 1 },
      { kind: "handshaking", hop: 1, total: 1, rttMs: null },
      { kind: "authenticating", method: "password" },
      {
        kind: "failed",
        error: { code: "auth_failed", message: "Denied", detail: null, retryable: false },
      },
    ]);
    expect(linkState(login, 1)).toBe("done");
    expect(nodeState(login, 1)).toBe("broken");
    expect(stepState(login, ["login"])).toBe("broken");
  });
});

it("asks for a touch while a security key signs", () => {
  const at = run([
    { kind: "connecting", hop: 1, total: 1 },
    { kind: "authenticating", method: "security-key" },
  ]);
  expect(stageLabel(at, ["web-01"])).toBe("Touch your security key");
});

it("says when the server has to wake up first", () => {
  let p = run([{ kind: "connecting", hop: 1, total: 1 }, { kind: "waking" }]);
  expect(stageLabel(p, ["nas"])).toBe("Waking nas");
  p = advance(p, { kind: "handshaking", hop: 1, total: 1, rttMs: 4 });
  expect(stageLabel(p, ["nas"])).toBe("Securing the connection to nas");
});

describe("the line to the server", () => {
  const two: SessionState[] = [
    { kind: "connecting", hop: 1, total: 2 },
    { kind: "handshaking", hop: 1, total: 2, rttMs: 9 },
    { kind: "authenticating", method: "agent" },
    { kind: "connecting", hop: 2, total: 2 },
    { kind: "handshaking", hop: 2, total: 2, rttMs: 9 },
    { kind: "authenticating", method: "publickey" },
    { kind: "opening_shell" },
    { kind: "ready" },
  ];

  it("only ever moves forward, and is all covered at the end only", () => {
    const parts = two.map((_, i) => pathPart(run(two.slice(0, i + 1))));
    expect(parts).toEqual([...parts].sort((a, b) => a - b));
    expect(parts.filter((x) => x === 1)).toHaveLength(1);
    expect(parts.at(-1)).toBe(1);
  });

  it("has one stop for each server on the way", () => {
    expect(stopsOf(START)).toEqual([]);
    expect(stopsOf(run(two.slice(0, 3)))).toEqual([{ at: 0.5, passed: false }]);
    expect(stopsOf(run(two.slice(0, 4)))).toEqual([{ at: 0.5, passed: true }]);
    expect(pathPart(run(two.slice(0, 3)))).toBeLessThan(0.5);
    expect(pathPart(run(two.slice(0, 4)))).toBeGreaterThan(0.5);
  });

  it("isn't covered for a shell that never started", () => {
    const error = { code: "internal", message: "No", detail: null, retryable: true } as const;
    expect(pathPart(run([{ kind: "ready" }, { kind: "failed", error }]))).toBeLessThan(0.2);
  });

  it("stays where it broke", () => {
    const at = run(two.slice(0, 3));
    const error = { code: "auth_failed", message: "No", detail: null, retryable: false } as const;
    expect(pathPart(advance(at, { kind: "failed", error }))).toBe(pathPart(at));
  });
});
