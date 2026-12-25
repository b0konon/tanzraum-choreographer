import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { defaultStage, inspectMove, recommend } from "../src/formations";
import {
  sample,
  type Obstacle,
  type PathControl,
  type Point,
} from "../src/model";
import { pathPoint } from "../src/paths";
import { library, projectFiles, validateRoutine } from "../src/storage";

const prop: Obstacle = {
  id: "p",
  name: "Piano",
  kind: "prop",
  shape: "rect",
  x: 50,
  y: 50,
  width: 20,
  height: 10,
};
const zone: Obstacle = {
  ...prop,
  id: "z",
  name: "Trapdoor",
  kind: "zone",
  shape: "ellipse",
};

function hits(
  from: Point,
  to?: Point,
  control?: PathControl,
  obstacles = [prop, zone],
  seconds = 3,
) {
  return inspectMove(
    [from],
    to && [to],
    seconds,
    defaultStage,
    control && [control],
    [[0.2, 0.8]],
    obstacles,
  ).issues.filter((w) => w.kind === "obstacle");
}

test("stationary contacts include boundaries but exclude ellipse corners", () => {
  expect(hits([40, 45])).toEqual([
    { kind: "obstacle", i: 0, distance: 0, obstacleId: "p", t: 0 },
  ]);
  expect(hits([56, 54])).toHaveLength(2);
  expect(hits([50, 50], [100, 50]).map((w) => w.t)).toEqual([0, 0]);
  expect(hits([39.999, 50])).toEqual([]);
});

test("straight crossings report first contact in global travel time", () => {
  const issues = hits([0, 50], [100, 50]);
  expect(issues).toHaveLength(2);
  for (const w of issues) expect(w.t).toBeCloseTo(0.44, 10);
  expect(hits([0, 45], [100, 45])[1].t).toBeCloseTo(0.5, 7);
  expect(hits([0, 44.999999], [100, 44.999999])).toEqual([]);
  expect(hits([0, 40], [100, 40], [50, 60], [prop])[0].t).toBeCloseTo(0.44, 9);
});

test("a reversing cubic reports only its first entry per obstacle", () => {
  // x(t) = 300t(1-t), so the first crossing of x=48 is at t=0.2.
  const issues = hits(
    [0, 50],
    [0, 50],
    [
      [100, 50],
      [100, 50],
    ],
    [prop, zone].map((o) => ({ ...o, x: 58 })),
  );
  expect(issues).toHaveLength(2);
  for (const w of issues) expect(w.t).toBeCloseTo(0.32, 10);
});

test.each([prop, zone])(
  "$shape detects thin curved crossings and tangencies without chord false positives",
  (o) => {
    const from: Point = [0, 20],
      to: Point = [100, 20];
    for (const control of [
      [50, 80],
      [
        [20, 60],
        [80, 60],
      ],
    ] as PathControl[]) {
      const [x, y] = pathPoint(from, to, control, 0.37231);
      const tiny = { ...o, x, y, width: 1e-8, height: 1e-8 };
      expect(hits(from, to, control, [tiny])[0].t).toBeCloseTo(
        0.2 + 0.6 * 0.37231,
        8,
      );
      expect(hits(from, to, control, [{ ...o, y: 55 }])[0].t).toBeCloseTo(
        0.5,
        7,
      );
      expect(hits(from, to, control, [{ ...o, y: 55.000001 }])).toEqual([]);
      expect(hits(from, to, control, [{ ...o, y: 20 }])).toEqual([]);
    }
  },
);

test("wing entrances and exits include the stage edge, with no wing switches or instantaneous sweeps", () => {
  const edge = { ...zone, x: 10 };
  expect(hits([-10, 50], [90, 50], undefined, [edge])[0].t).toBeCloseTo(0.26);
  expect(hits([90, 50], [-10, 50], undefined, [edge])[0].t).toBeCloseTo(0.62);
  expect(hits([-10, 50], [110, 50], [50, 50])).toEqual([]);
  expect(hits([0, 50], [100, 50], undefined, [prop], 0)).toEqual([]);
  expect(hits([50, 50], [100, 50], undefined, [prop], 0)[0].t).toBe(0);
});

test("recommendations count crossings and arrivals once and allow leaving an obstacle", () => {
  const warnings = (x: number, travel = 10) =>
    recommend({ points: [[x, 50]], travel }, defaultStage, [prop]).find(
      (r) => r.name === "Center",
    )!.warnings;
  expect(warnings(0)).toBe(1);
  expect(warnings(50)).toBe(1);
  expect(warnings(50, 0)).toBe(1);
  const choices = recommend({ points: [[0, 50]], travel: 10 }, defaultStage, [
    prop,
  ]);
  expect(choices.find((r) => r.name === "Stage left")!.warnings).toBe(1);
  expect(choices[0].warnings).toBe(0);
  expect(
    recommend({ points: [[50, 50]], travel: 10 }, defaultStage, [prop])[0]
      .warnings,
  ).toBe(0);
});

test("archive, JSON and library preserve project obstacles and legacy absence", async () => {
  const data = { ...sample(), obstacles: [prop, zone] };
  const file = await projectFiles.save({ data });
  expect((await projectFiles.open(file)).data).toEqual(data);
  expect(
    (await projectFiles.open(new Blob([JSON.stringify(sample())]))).data,
  ).toEqual(sample());
  const row = await library.create({ data });
  expect((await library.duplicate(row.id)).data.obstacles).toEqual(
    data.obstacles,
  );
  expect(
    validateRoutine({ ...sample(), obstacles: [{ ...zone, name: "  X  " }] })
      .obstacles![0].name,
  ).toBe("X");
});

test("rejects malformed, oversized, duplicate or offstage obstacles", () => {
  const hundred = Array.from({ length: 100 }, (_, i) => ({
    ...prop,
    id: String(i),
  }));
  expect(
    validateRoutine({ ...sample(), obstacles: hundred }).obstacles,
  ).toHaveLength(100);
  for (const obstacles of [
    null,
    {},
    [null],
    [prop, prop],
    [...hundred, prop],
    ...[
      { id: " " },
      { name: " " },
      { name: "a".repeat(81) },
      { kind: "box" },
      { shape: "circle" },
      { x: 9 },
      { x: 91 },
      { y: 4 },
      { y: 96 },
      { width: 0 },
      { height: -1 },
      { width: Infinity },
      { x: NaN },
      { y: "50" },
    ].map((change) => [{ ...prop, ...change }]),
  ]) {
    expect(() =>
      validateRoutine({ ...sample(), obstacles: obstacles as Obstacle[] }),
    ).toThrow();
  }
});
