import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { planBoundary } from "../src/boundaries";
import { edit, get, historyStep, init, listProjects, start } from "../src/editor";
import { sample } from "../src/model";
import { library } from "../src/storage";
import { moveProgress, setTiming } from "../src/timing";

test("moving an end shifts all later cues and keeps outgoing travel", () => {
  const data = sample();
  const before = structuredClone(data);
  const plan = planBoundary(data.forms, 1, "end", 18.26)!;
  expect(data).toEqual(before);
  expect(plan).toEqual({ duration: 10.3, travel: 3, time: 18.3 });
  data.forms[1].duration = plan.duration;
  for (let i = 0; i <= data.forms.length; i++)
    expect(start(i, data)).toBeCloseTo(start(i, before) + (i > 1 ? 2.3 : 0));
});

test("ends respect outgoing travel, duration limits and unused final travel", () => {
  const { forms } = sample();
  expect(planBoundary(forms, 1, "end", -20)).toEqual({
    duration: 3, travel: 3, time: 11,
  });
  expect(planBoundary(forms, 1, "end", 9999)).toEqual({
    duration: 3600, travel: 3, time: 3608,
  });
  forms[0].travel = 0;
  expect(planBoundary(forms, 0, "end", 0)?.duration).toBe(0.1);
  forms[5].travel = 4;
  expect(planBoundary(forms, 5, "end", 39)).toEqual({
    duration: 0.1, travel: 0.1, time: 40.1,
  });
  expect(planBoundary(forms, 5, "end", 46)?.travel).toBe(4);
  expect(planBoundary(forms, 5, "travel", 44)).toBeNull();
});

test("transition start spans the full block through zero travel at a fixed end", () => {
  const { forms } = sample();
  forms[1].travel = 0;
  for (const [target, travel, time] of [[2, 8, 8], [12.42, 3.6, 12.4], [20, 0, 16]]) {
    expect(planBoundary(forms, 1, "travel", target)).toEqual({
      duration: 8, travel, time,
    });
  }
  expect(forms[1].travel).toBe(0);
});

test("snaps local half-tenths and preserves fractional imported bounds", () => {
  const { forms } = sample();
  forms[0].duration = 8.03;
  forms[1].duration = 4.27;
  forms[1].travel = 1.23;
  const end = planBoundary(forms, 1, "end", 10.18)!;
  expect(end.duration).toBe(2.2);
  expect(end.travel).toBe(1.23);
  expect(end.time).toBeCloseTo(10.23);
  expect(planBoundary(forms, 1, "end", 0)?.duration).toBe(1.23);
  const move = planBoundary(forms, 1, "travel", 10.15)!;
  expect(move.duration).toBe(4.27);
  expect(move.travel).toBe(2.2);
  expect(move.time).toBeCloseTo(10.1);
  expect(planBoundary(forms, 1, "travel", 0)?.travel).toBe(4.27);
});

test("rejects missing cues, non-finite targets and invalid timing data", () => {
  const { forms } = sample();
  expect(planBoundary([], 0, "end", 1)).toBeNull();
  for (const index of [-1, 0.5, NaN, forms.length])
    expect(planBoundary(forms, index, "end", 1)).toBeNull();
  for (const target of [NaN, Infinity, -Infinity])
    expect(planBoundary(forms, 0, "travel", target)).toBeNull();
  forms[1].travel = 9;
  expect(planBoundary(forms, 1, "end", 10)).toBeNull();
  forms[0].duration = NaN;
  expect(planBoundary(forms, 0, "travel", 2)).toBeNull();
});

test("editing travel scales dancer windows and preserves curves and wings through history", async () => {
  const data = sample();
  const form = data.forms[0];
  setTiming(form, [0], [0.25, 0.75]);
  form.controls = form.points.map((_, i) => i === 0 ? [40, 60] : null);
  form.wings = form.points.map((_, i) => i === 1 ? "left" : null);
  await library.create({ data });
  await init();
  const { duration, travel, time } = planBoundary(get().data.forms, 0, "travel", 2)!;
  edit((draft) => Object.assign(draft.forms[0], { duration, travel }));
  const changed = structuredClone(data);
  changed.forms[0].travel = 6;
  expect(get().data).toEqual(changed);
  const current = get().data.forms[0];
  const progress = (t: number) =>
    moveProgress((t - time) / current.travel, current.timings?.[0]);
  expect([3.5, 5, 6.5].map(progress)).toEqual([0, 0.5, 1]);
  historyStep();
  expect(get().data).toEqual(data);
  historyStep(true);
  expect(get().data).toEqual(changed);
  await listProjects();
});
