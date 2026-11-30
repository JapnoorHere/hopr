import { expect, it } from "vitest";
import { wheelZoom } from "./wheelzoom";

function run(deltas: { y: number; at: number; mode?: number }[]) {
  const steps: number[] = [];
  const on = wheelZoom(
    () => true,
    (s) => steps.push(s),
  );
  for (const d of deltas) {
    on({
      ctrlKey: true,
      deltaY: d.y,
      deltaMode: d.mode ?? 0,
      timeStamp: d.at,
      preventDefault() {},
      stopPropagation() {},
    } as WheelEvent);
  }
  return steps;
}

it("takes one step per wheel notch", () => {
  expect(run([{ y: -120, at: 0 }])).toEqual([1]);
  expect(run([{ y: 3, at: 0, mode: 1 }])).toEqual([-1]);
});

it("adds up a pinch, and forgets it after a pause", () => {
  expect(run(Array.from({ length: 9 }, (_, i) => ({ y: -10, at: i * 16 })))).toEqual([1, 1]);
  expect(
    run([
      { y: -30, at: 0 },
      { y: -30, at: 1000 },
    ]),
  ).toEqual([]);
});
