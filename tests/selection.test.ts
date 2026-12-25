import { expect, test } from "vitest";
import type { Point } from "../src/model";
import {
  inBox,
  translate,
  arrange,
  transformGroup,
  identity,
  snapDelta,
} from "../src/selection";

const points: Point[] = [
  [10, 20],
  [80, 40],
  [25, 90],
  [30, 35],
];
test("rectangle includes centers on the edge in either direction", () => {
  expect(inBox(points, [10, 20], [30, 40])).toEqual([0, 3]);
  expect(inBox(points, [30, 40], [10, 20])).toEqual([0, 3]);
  expect(inBox(points, [0, 0], [1, 1])).toEqual([]);
});
test("one group delta stops at each boundary independently", () => {
  expect(translate(points, [0, 1], [60, -70])).toEqual([
    [30, 0],
    [100, 20],
    [25, 90],
    [30, 35],
  ]);
  expect(translate(points, [0, 2], [-50, 50])).toEqual([
    [0, 30],
    [80, 40],
    [15, 100],
    [30, 35],
  ]);
  expect(translate(points, [0, 1], [60, 5])[1]).toEqual([100, 45]);
});
test("pair swap and alignment leave other dancers unchanged", () => {
  expect(arrange(points, [1, 0], "swap")).toEqual([
    [80, 40],
    [10, 20],
    [25, 90],
    [30, 35],
  ]);
  expect(arrange(points, [0, 1], "row")).toEqual([
    [10, 30],
    [80, 30],
    [25, 90],
    [30, 35],
  ]);
  expect(arrange(points, [0, 1], "column")).toEqual([
    [45, 20],
    [45, 40],
    [25, 90],
    [30, 35],
  ]);
});
test("spacing preserves position order regardless of selection order", () => {
  expect(arrange(points, [2, 0, 1], "spaceX")).toEqual([
    [10, 20],
    [80, 40],
    [45, 90],
    [30, 35],
  ]);
  expect(arrange(points, [1, 2, 0], "spaceY")).toEqual([
    [10, 20],
    [80, 55],
    [25, 90],
    [30, 35],
  ]);
});

const stage = { width: 12, depth: 6, spacing: 0.8, speed: 2 };
const group: Point[] = [
  [40, 50],
  [60, 50],
  [50, 70],
  [90, 90],
];
test("quarter turns use metres rather than normalized stage coordinates", () => {
  const rotated = transformGroup(group, [0, 1], stage, {
    ...identity,
    angle: 90,
  });
  expect(rotated).toEqual([
    [50, 30],
    [50, 70],
    [50, 70],
    [90, 90],
  ]);
  expect(
    transformGroup(rotated!, [0, 1], stage, { ...identity, angle: -90 }),
  ).toEqual(group);
});
test("mirror axes use the selection bounds and preserve other dancers", () => {
  expect(
    transformGroup(group, [0, 1, 2], stage, { ...identity, flipX: true }),
  ).toEqual([
    [60, 50],
    [40, 50],
    [50, 70],
    [90, 90],
  ]);
  expect(
    transformGroup(group, [0, 1, 2], stage, { ...identity, flipY: true }),
  ).toEqual([
    [40, 70],
    [60, 70],
    [50, 50],
    [90, 90],
  ]);
});
test("reject rotations that would go offstage without changing positions", () => {
  const before = structuredClone(points);
  expect(
    transformGroup(points, [0, 1], stage, { ...identity, angle: 90 }),
  ).toBeNull();
  expect(points).toEqual(before);
});
test("group snapping uses the grabbed dancer as the anchor", () => {
  const delta = snapDelta(group[1], [7, 14], stage, 1);
  const moved = translate(group, [0, 1], delta);
  expect(moved[1][0]).toBeCloseTo((100 * 8) / 12);
  expect(moved[1][1]).toBeCloseTo((100 * 4) / 6);
  expect(moved[1][0] - moved[0][0]).toBeCloseTo(20);
  expect(moved[2]).toEqual(group[2]);
});
test("snap to edges on partial grid cells", () => {
  expect(
    snapDelta([50, 50], [49, 49], { ...stage, width: 12.5, depth: 5.25 }, 1),
  ).toEqual([50, 50]);
});
