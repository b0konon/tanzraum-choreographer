import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { edit, get, historyStep, init, listProjects } from "../src/editor";
import { defaultStage, inspectMove, recommend } from "../src/formations";
import { removeDancer, sample, type Point } from "../src/model";
import { library, projectFiles, validateRoutine } from "../src/storage";
import { setWing, stagePoints, wingPoint } from "../src/wings";

test("wing changes respect locks and preserve return positions and depth", () => {
  const form = sample().forms[0];
  form.locked = form.points.map((_, i) => i === 1);
  const original = structuredClone(form);
  setWing(form, [0, 1, 2], "left");
  setWing(form, [2], "right");
  expect(stagePoints(form).slice(0, 3)).toEqual([
    [-10, 13],
    [88, 13],
    [110, 36],
  ]);
  expect(form.points).toEqual(original.points);
  expect(wingPoint([12, 13])).toEqual([12, 13]);
  setWing(form, [0, 2], null);
  expect(form).toStrictEqual(original);
});

test("legacy data remains valid and wings require a valid entry per dancer", () => {
  const data = sample();
  expect(validateRoutine(data)).toBe(data);
  for (const wings of [
    null,
    "left",
    [null],
    Array(8).fill("center"),
    Array(8).fill(false),
  ]) {
    Object.assign(data.forms[0], { wings });
    expect(() => validateRoutine(data)).toThrow();
  }
  data.forms[0].wings = Array(8).fill("left");
  data.forms[0].points[0] = [-10, 50];
  expect(() => validateRoutine(data)).toThrow();
});

test("wings survive roster removal, duplication, history, autosave and export", async () => {
  const data = sample();
  setWing(data.forms[0], [1, 2], "right");
  setWing(data.forms[1], [2], "left");
  removeDancer(data, 1);
  expect(data.forms.map((f) => f.wings?.[1]).slice(0, 2)).toEqual([
    "right",
    "left",
  ]);
  const { id } = await library.create({ data: validateRoutine(data) });
  await init();
  edit((d) => d.forms.splice(1, 0, structuredClone(d.forms[0])), 1);
  edit((d, i) => setWing(d.forms[i], [1], null));
  const saved = get().data;
  expect(saved.forms[0].wings?.[1]).toBe("right");
  expect(saved.forms[1].wings).toBeUndefined();
  historyStep();
  expect(get().data.forms[1].wings?.[1]).toBe("right");
  historyStep(true);
  expect(get().data).toEqual(saved);
  expect((await listProjects()).find((p) => p.id === id)?.data).toEqual(saved);
  expect(
    (await projectFiles.open(await projectFiles.save({ data: saved }))).data,
  ).toEqual(saved);
});

test("a wing-to-wing change is absent even with an outgoing curve", () => {
  const points: Point[] = [
    [-10, 50],
    [-10, 50],
    [50, 50],
  ];
  const empty = { issues: [], total: 0, max: 0 };
  expect(inspectMove(points, null, 0, defaultStage)).toEqual(empty);
  expect(
    inspectMove(
      points,
      [
        [110, 50],
        [-10, 50],
        [50, 50],
      ],
      1,
      defaultStage,
      [[50, 50], [100, 50], null],
    ),
  ).toEqual(empty);
});

test("entrances and exits count full travel and retain roster indices", () => {
  const from: Point[] = [
    [110, 50],
    [-10, 50],
    [20, 50],
  ];
  const to: Point[] = [
    [-10, 50],
    [50, 50],
    [20, 50],
  ];
  for (const [a, b] of [
    [from, to],
    [to, from],
  ]) {
    const move = inspectMove(a, b, 1, defaultStage);
    expect(move.total).toBe(6);
    expect(move.issues).toEqual([
      { kind: "speed", i: 1, distance: 6, t: 0 },
      { kind: "collision", i: 2, j: 1, distance: 0, t: 0.5 },
    ]);
  }
});

test("curved entrances use the original clock and ignore wing-only proximity", () => {
  const move = inspectMove(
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
  );
  expect(move.max).toBeGreaterThan(6);
  expect(move.issues).toHaveLength(1);
  expect(move.issues[0].t).toBeCloseTo(0.5);
  expect(
    inspectMove(
      [
        [-10, 50],
        [-10, 50],
      ],
      [
        [90, 50],
        [10, 50],
      ],
      10,
      defaultStage,
    ).issues,
  ).toEqual([]);
});

test("suggestions rank only active dancers and keep the full roster order", () => {
  const form = sample().forms[0];
  setWing(form, [0, 2, 3, 5, 6, 7], "left");
  const active = [form.points[1], form.points[4]];
  const expected = recommend(
    { points: active, travel: form.travel },
    defaultStage,
  );
  const choices = recommend(form, defaultStage);
  expect(
    choices.map(({ points, ...rest }) => ({
      ...rest,
      points: [points[1], points[4]],
    })),
  ).toEqual(expected);
  for (const choice of choices)
    form.wings?.forEach((wing, i) => {
      if (wing) expect(choice.points[i]).toEqual(form.points[i]);
    });
  setWing(form, [1, 4], "right");
  expect(recommend(form, defaultStage)).toEqual([]);
});
