import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { edit, get, historyStep, init, listProjects } from "../src/editor";
import { defaultStage, inspectMove, recommend } from "../src/formations";
import { removeDancer, sample, type Point } from "../src/model";
import { library, projectFiles, validateRoutine } from "../src/storage";
import { moveProgress, setTiming } from "../src/timing";

test("progress holds at both ends and defaults to full travel", () => {
  const times = [-1, 0, 0.25, 0.375, 0.5, 1, 2];
  expect(times.map((t) => moveProgress(t, [0.25, 0.5]))).toEqual([
    0, 0, 0, 0.5, 1, 1, 1,
  ]);
  expect(times.map((t) => moveProgress(t))).toEqual([
    0, 0, 0.25, 0.375, 0.5, 1, 1,
  ]);
  expect(moveProgress(0.7, null)).toBe(0.7);
});

test("timing follows the roster even for locked dancers and resets compactly", () => {
  const data = sample();
  const form = data.forms[0];
  form.locked = form.points.map(() => true);
  setTiming(form, [-1, 1, 3, 10], [0.2, 0.6]);
  removeDancer(data, 0);
  expect(form.timings).toEqual([
    [0.2, 0.6],
    null,
    [0.2, 0.6],
    null,
    null,
    null,
    null,
  ]);
  setTiming(form, [2], null);
  expect(form.timings?.[0]).toEqual([0.2, 0.6]);
  setTiming(form, [0], [0, 1]);
  expect(form.timings).toBeUndefined();
});

test("timings round-trip and invalid roster lengths or windows are rejected", async () => {
  const data = sample();
  const form = data.forms[0];
  setTiming(form, [0], [0.2, 0.8]);
  for (const file of [
    await projectFiles.save({ data }),
    new Blob([JSON.stringify(data)]),
  ])
    expect((await projectFiles.open(file)).data).toEqual(data);
  for (const timings of [
    null,
    {},
    [],
    [[0, 1]],
    ...[
      [0],
      [0, 1, 2],
      [-1, 1],
      [0, 1.1],
      [0, 0],
      [1, 0],
      [NaN, 1],
      ["0", 1],
      false,
    ].map((v) => form.points.map(() => v)),
  ]) {
    Object.assign(form, { timings });
    expect(() => validateRoutine(data)).toThrow();
  }
});

test("new destinations use full travel, duplicates keep timing through undo and autosave", async () => {
  const data = sample();
  const { id } = await library.create({ data });
  await init();
  edit((d) => setTiming(d.forms[0], [0], [0.5, 1]));
  expect(recommend(get().data.forms[0], defaultStage)).toEqual(
    recommend(data.forms[0], defaultStage),
  );
  edit((d) => d.forms.splice(1, 0, structuredClone(d.forms[0])));
  expect(get().data.forms[0].timings).toBeUndefined();
  expect(get().data.forms[1].timings?.[0]).toEqual([0.5, 1]);
  historyStep();
  expect(get().data.forms[0].timings?.[0]).toEqual([0.5, 1]);
  historyStep(true);
  expect((await listProjects()).find((row) => row.id === id)?.data).toEqual(
    get().data,
  );
});

const from: Point[] = [
  [0, 50],
  [50, 0],
];
const to: Point[] = [
  [100, 50],
  [50, 100],
];

test("staggering removes a crossing and speed uses the active duration", () => {
  expect(inspectMove(from, to, 8, defaultStage).issues[0].kind).toBe(
    "collision",
  );
  expect(
    inspectMove(from, to, 8, defaultStage, undefined, [
      [0.5, 1],
      [0, 0.5],
    ]).issues,
  ).toEqual([{ kind: "speed", i: 0, distance: 10, t: 0.5 }]);
});

test("a pass can occur before a delayed departure or after an early arrival", () => {
  const center: Point = [50, 50];
  for (const early of [false, true]) {
    const { issues } = inspectMove(
      [from[0], early ? from[1] : center],
      [to[0], early ? center : to[1]],
      20,
      defaultStage,
      undefined,
      [null, early ? [0, 0.25] : [0.75, 1]],
    );
    expect(issues).toEqual([
      { kind: "collision", i: 1, j: 0, distance: 0, t: 0.5 },
    ]);
  }
});

test("a curved entrance uses global time for a narrow pass and counts wing travel", () => {
  const { issues } = inspectMove(
    [
      [-10, 50],
      [40, 50],
    ],
    [
      [50, 50],
      [40, 50],
    ],
    10,
    defaultStage,
    [[60, 50], null],
    [[0.7, 0.7001], null],
  );
  expect(issues).toHaveLength(2);
  expect(issues[0]).toMatchObject({ kind: "speed", t: 0.7 });
  expect(issues[0].distance).toBeGreaterThan(6);
  expect(issues[1].kind).toBe("collision");
  expect(issues[1].t).toBeCloseTo(0.70005, 10);
  expect(issues[1].distance).toBeCloseTo(0, 9);
});

test("overlapping windows use both local clocks and report a global fraction", () => {
  const { issues } = inspectMove(from, to, 20, defaultStage, undefined, [
    [0.2, 1],
    [0.4, 0.8],
  ]);
  expect(issues).toHaveLength(1);
  expect(issues[0].kind).toBe("collision");
  expect(issues[0].distance).toBeCloseTo(0, 9);
  expect(issues[0].t).toBeCloseTo(0.6, 9);
});

test("an early exit cannot collide with a later entrance in the same wing", () => {
  expect(
    inspectMove(
      [
        [50, 50],
        [-10, 50],
      ],
      [
        [-10, 50],
        [50, 50],
      ],
      10,
      defaultStage,
      undefined,
      [
        [0, 0.4],
        [0.6, 1],
      ],
    ).issues,
  ).toEqual([]);
});
