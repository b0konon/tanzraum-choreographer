import { expect, test } from "vitest";
import type { Point } from "../src/model";
import {
  inBox,
  translate,
  arrange,
  cycle,
  transformGroup,
  identity,
  nudgePoints,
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
test("stretching scales each stage axis around the center of the selection", () => {
  const scaled = (change: Partial<typeof identity>) =>
    transformGroup(group, [0, 1, 2], stage, { ...identity, ...change });
  expect(scaled({ scaleX: 2 })).toEqual([
    [30, 50],
    [70, 50],
    [50, 70],
    [90, 90],
  ]);
  expect(scaled({ scaleY: 0.5 })).toEqual([
    [40, 55],
    [60, 55],
    [50, 65],
    [90, 90],
  ]);
  expect(scaled({ scaleX: 0.5, scaleY: 2 })).toEqual([
    [45, 40],
    [55, 40],
    [50, 80],
    [90, 90],
  ]);
});
test("width still means across the stage after a quarter turn", () => {
  // The pair is 2.4 m apart across, so turning makes it 2.4 m deep.
  const turned = { ...identity, angle: 90 };
  expect(
    transformGroup(group, [0, 1], stage, { ...turned, scaleX: 3 }),
  ).toEqual(transformGroup(group, [0, 1], stage, turned));
  expect(
    transformGroup(group, [0, 1], stage, { ...turned, scaleY: 2 })?.slice(0, 2),
  ).toEqual([
    [50, 10],
    [50, 90],
  ]);
});
test("stretching may reach the stage edge but not pass it", () => {
  const stretch = (scaleX: number) =>
    transformGroup(group, [0, 1], stage, { ...identity, scaleX });
  expect(stretch(5)?.slice(0, 2)).toEqual([
    [0, 50],
    [100, 50],
  ]);
  expect(stretch(5.05)).toBeNull();
  // A turn that only fits once the group is pulled together.
  const turn = { ...identity, angle: 90 };
  expect(transformGroup(points, [0, 1], stage, turn)).toBeNull();
  expect(
    transformGroup(points, [0, 1], stage, { ...turn, scaleY: 0.25 }),
  ).not.toBeNull();
});
test("a neutral transform changes nothing, not even rounding", () => {
  const thirds: Point[] = [
    [100 / 3, 200 / 3],
    [200 / 3, 100 / 7],
  ];
  expect(transformGroup(thirds, [0, 1], stage, identity)).toEqual(thirds);
});
test("cycling follows selection order and wraps in both directions", () => {
  const before = structuredClone(points);
  const order = [3, 0, 2];
  // 3 takes 0's spot, 0 takes 2's and 2 takes 3's.
  expect(cycle(points, order, 1)).toEqual([
    [25, 90],
    [80, 40],
    [30, 35],
    [10, 20],
  ]);
  expect(cycle(points, order, -1)).toEqual([
    [30, 35],
    [80, 40],
    [10, 20],
    [25, 90],
  ]);
  expect(cycle(cycle(points, order, 1), order, -1)).toEqual(points);
  expect(cycle(points, order, 2)).toEqual(cycle(points, order, -1));
  expect(cycle(points, order, -4)).toEqual(cycle(points, order, -1));
  expect(cycle(points, order, 3)).toEqual(points);
  expect(points).toEqual(before);
});

test("keyboard movement uses metres, respects locks and wings, and preserves group shape at edges", () => {
  const stage = { width: 10, depth: 5, speed: 2, spacing: 1 };
  const form = {
    points,
    name: "A",
    duration: 8,
    travel: 2,
    note: "",
    locked: [false, false, true, false],
    wings: [null, null, null, "right" as const],
  };
  const move = (key: string, grid = 0, fine = false) =>
    nudgePoints(form, [0, 1, 2, 3], 0, stage, key, grid, fine);
  expect(move("ArrowRight")).toEqual([
    [12.5, 20],
    [82.5, 40],
    [25, 90],
    [30, 35],
  ]);
  expect(move("ArrowUp", 0, true)[0]).toEqual([10, 19]);
  expect(move("ArrowDown", 1)[0]).toEqual([10, 40]);
  expect(move("ArrowLeft", 2).slice(0, 2)).toEqual([
    [0, 20],
    [70, 40],
  ]);
  expect(move("ArrowRight", 5).slice(0, 2)).toEqual([
    [30, 20],
    [100, 40],
  ]);
});
