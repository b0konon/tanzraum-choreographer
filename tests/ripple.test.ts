import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { edit, get, historyStep, init, listProjects } from "../src/editor";
import { sample, type Formation } from "../src/model";
import { planRipple } from "../src/ripple";
import { library } from "../src/storage";
import { setTiming, validTiming } from "../src/timing";
import { timingStep } from "../src/timingEditing";

const form: Formation = {
  ...sample().forms[0],
  points: [
    [10, 70],
    [60, 10],
    [10, 10],
    [90, 90],
  ],
  travel: 2,
};
const next: Formation = {
  ...form,
  points: [
    [90, 10],
    [40, 90],
    [90, 90],
    [10, 10],
  ],
};

test("orders departures from each edge, breaking ties in selection order", () => {
  const ids = [2, 3, 0, 1];
  const before = structuredClone(form);
  for (const [order, expected] of [
    ["selection", [2, 3, 0, 1]],
    ["left", [2, 0, 1, 3]],
    ["right", [3, 1, 2, 0]],
    ["front", [3, 0, 2, 1]],
    ["back", [2, 1, 0, 3]],
  ] as const)
    expect(planRipple(form, next, ids, order, 0.25).ids).toEqual(expected);
  expect(ids).toEqual([2, 3, 0, 1]);
  expect(form).toEqual(before);
});

test("uses wing departures, exits and locked loops but skips stationary and offstage dancers", () => {
  const [a, b] = sample().forms;
  b.points = structuredClone(a.points);
  a.wings = ["right", null, "left", null, null, null, "left", null];
  b.wings = [null, "left", "right", null, null, null, null, null];
  a.controls = [null, null, null, [50, 50], a.points[4], null, null, null];
  a.locked = a.points.map(() => true);
  const ids = [0, 1, 2, 3, 4, 5, 6, 7, 1, -1, 99];
  expect(planRipple(a, b, ids, "left", 0.5).ids).toEqual([6, 3, 1, 0]);
});

test("fractional departures give equal windows finishing at full travel", () => {
  const plan = planRipple(form, next, [2, 0, 1], "selection", 0.125);
  expect(plan.error).toBeNull();
  expect(plan.timings).toEqual([
    [0, 0.875],
    [0.0625, 0.9375],
    [0.125, 1],
  ]);
});

test("accepts a decimal limit despite floating-point rounding", () => {
  const plan = planRipple(
    { ...form, travel: 2.8 },
    next,
    [0, 1, 2, 3],
    "left",
    0.9,
  );
  expect(plan.error).toBeNull();
  expect(plan.timings[3][1]).toBe(1);
});

test.each([2, 0.5, 0.08])(
  "reserves one timing step at the limit for %s seconds",
  (travel) => {
    const a = { ...form, travel };
    const plan = (delay: number) =>
      planRipple(a, next, [0, 1, 2, 3], "left", delay);
    const { maxDelay } = plan(0);
    expect(maxDelay).toBeCloseTo((travel - timingStep(travel)) / 3);
    const result = plan(maxDelay);
    expect(result.error).toBeNull();
    expect(result.timings).toHaveLength(4);
    for (const timing of result.timings) {
      expect(validTiming(timing)).toBe(true);
      expect((timing[1] - timing[0]) * travel).toBeCloseTo(timingStep(travel));
    }
    for (const delay of [0, -1, NaN, Infinity, maxDelay + 0.00001])
      expect(plan(delay)).toMatchObject({
        ids: [0, 2, 1, 3],
        timings: [],
        maxDelay,
        error: expect.any(String),
      });
  },
);

test("requires outgoing travel and two distinct movers", () => {
  for (const plan of [
    planRipple(form, undefined, [0, 1], "left", 0.1),
    planRipple({ ...form, travel: 0 }, next, [0, 1], "left", 0.1),
    planRipple(form, next, [1, 1], "left", 0.1),
    planRipple(form, form, [0, 1], "left", 0.1),
  ])
    expect(plan).toMatchObject({
      timings: [],
      maxDelay: 0,
      error: expect.any(String),
    });
});

test("one edit saves the ripple and undo restores previous timing", async () => {
  const data = sample();
  setTiming(data.forms[0], [1, 4], [0.2, 0.7]);
  const { id } = await library.create({ data });
  await init();
  const plan = planRipple(data.forms[0], data.forms[1], [1, 0, 2], "left", 0.5);
  edit((d) => {
    plan.ids.forEach((i, j) => setTiming(d.forms[0], [i], plan.timings[j]));
  });
  const saved = (await listProjects()).find((row) => row.id === id)!.data;
  expect(saved.forms[0].timings).toEqual([
    [0, 2 / 3],
    [1 / 3, 1],
    [1 / 6, 2.5 / 3],
    null,
    [0.2, 0.7],
    null,
    null,
    null,
  ]);
  historyStep();
  expect(get().data).toEqual(data);
  historyStep(true);
  expect(get().data).toEqual(saved);
});
