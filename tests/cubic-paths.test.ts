import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { inspectMove } from "../src/formations";
import { sample, type Point } from "../src/model";
import { isCubic, pathPoint } from "../src/paths";
import { planRipple } from "../src/ripple";
import { projectFiles, validateRoutine } from "../src/storage";

const stage = { width: 1000, depth: 1000, speed: 1000, spacing: 0.1 };
const start: Point = [0, 50],
  end: Point = [100, 50];
const curve: [Point, Point] = [
  [20, 0],
  [80, 100],
];

test("two handles bend opposite halves of the path in order", () => {
  expect(isCubic(curve)).toBe(true);
  for (const value of [start, null, undefined])
    expect(isCubic(value)).toBe(false);
  expect(pathPoint(start, end, curve, 0)).toEqual(start);
  expect(pathPoint(start, end, curve, 0.25)).toEqual([21.25, 35.9375]);
  expect(pathPoint(start, end, curve, 0.75)).toEqual([78.75, 64.0625]);
  expect(pathPoint(start, end, curve, 1)).toEqual(end);
});

test("metric length includes a short reversal hidden between samples", () => {
  // x'(t) = 300(t - .1)(t - .2), with .05 m of backwards travel.
  const result = inspectMove(
    [[20, 0]],
    [[81, 0]],
    1,
    { ...stage, width: 100, speed: 61.05 },
    [
      [
        [22, 0],
        [9, 0],
      ],
    ],
  );
  expect(result.total).toBeCloseTo(61.1, 9);
  expect(result.issues.map((i) => i.kind)).toEqual(["speed"]);
  // This semicircular-looking cubic has speed 30(t² + (1-t)²).
  const arc = inspectMove(
    [[0, 0]],
    [[100, 0]],
    1,
    { ...stage, width: 10, depth: 20, speed: 20 },
    [
      [
        [0, 50],
        [100, 50],
      ],
    ],
  );
  expect(arc.max).toBeCloseTo(20, 9);
  expect(arc.issues).toEqual([]);
});

test("the last of three local minima can be the only unsafe pass", () => {
  // x(t) - 50 = 240(t-.2)(t-.5)(t-.8), y(t) = 3t.
  const target: Point = [50, 2.4];
  const { issues } = inspectMove(
    [[30.8, 0], target],
    [[69.2, 3], target],
    10,
    stage,
    [
      [
        [83.6, 1],
        [16.4, 2],
      ],
      null,
    ],
  );
  expect(issues).toHaveLength(1);
  expect(issues[0].kind).toBe("collision");
  expect(issues[0].t).toBeCloseTo(0.8, 10);
  expect(issues[0].distance).toBeCloseTo(0, 8);
});

test("timed cubic wing entry catches narrow onstage passes and ignores offstage ones", () => {
  const wing: Point = [-10, 50];
  const local = 0.314159265;
  const target = pathPoint(wing, end, curve, local);
  const check = (point: Point) =>
    inspectMove(
      [wing, point],
      [end, point],
      100,
      stage,
      [curve, null],
      [
        [0.32, 0.39],
        [0.33, 0.36],
      ],
    ).issues;
  const [pass] = check(target);
  expect(pass.kind).toBe("collision");
  expect(pass.t).toBeCloseTo(0.32 + local * 0.07, 10);
  expect(pass.distance).toBeCloseTo(0, 8);
  expect(check([target[0], target[1] + 0.02])).toEqual([]);
  expect(check([0, 50])).toEqual([]);
});

test("an offstage intersection between two timed entries is excluded", () => {
  const from: Point = [-10, 50];
  expect(
    inspectMove(
      [from, from],
      [
        [70, 0],
        [70, 100],
      ],
      100,
      stage,
      [
        [
          [0, 0],
          [10, 0],
        ],
        [
          [0, 100],
          [10, 100],
        ],
      ],
      [
        [0.1, 0.7],
        [0.1, 0.8],
      ],
    ).issues,
  ).toEqual([]);
});

test("a stationary cubic is excluded from a ripple, either moving handle qualifies", () => {
  const [a, b] = sample().forms;
  b.points = structuredClone(a.points);
  const [p, q, r] = a.points;
  a.controls = [
    [p, p],
    [q, start],
    [start, r],
  ];
  expect(planRipple(a, b, [0, 1, 2], "selection", 0.1).ids).toEqual([1, 2]);
});

test("mixed controls survive both file formats and malformed pairs are rejected", async () => {
  const data = sample();
  const form = data.forms[0];
  form.controls = data.dancers.map((_, i) =>
    i === 0 ? curve : i === 1 ? start : null,
  );
  for (const file of [
    await projectFiles.save({ data }),
    new Blob([JSON.stringify(data)]),
  ])
    expect((await projectFiles.open(file)).data).toEqual(data);
  for (const invalid of [
    [start],
    [start, 4],
    [null, start],
    [start, [1, 101]],
    [[NaN, 0], end],
    [start, end, start],
    [curve, curve],
  ]) {
    Object.assign(form.controls, { 0: invalid });
    expect(() => validateRoutine(data)).toThrow();
  }
});

test("two timed cubics pass through the same point only when their windows align", () => {
  // At local progress .25 and .75 the two paths coincide.
  const top: Point = [21.25, 57.03125];
  const cross = (finish: number) =>
    inspectMove(
      [start, top],
      [end, [21.25, 7.03125]],
      20,
      stage,
      [curve, [top, top]],
      [
        [0.5, 1],
        [0.125, finish],
      ],
    ).issues;
  expect(cross(0.7)).toEqual([]);
  const [issue] = cross(0.125 + 0.5 / 0.75);
  expect(issue.t).toBeCloseTo(0.625, 10);
  expect(issue.distance).toBeCloseTo(0, 8);
});

test("a right-wing entry touching the stage only at arrival has no earlier collision", () => {
  const wait: Point = [100, 99.9998];
  expect(
    inspectMove([[110, 0], wait], [[100, 100], wait], 20, stage, [
      [
        [100, 0],
        [100, 0],
      ],
      null,
    ]).issues,
  ).toEqual([]);
});
