import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { planBoundary } from "../src/boundaries";
import { edit, get, historyStep, init, listProjects, seek, start } from "../src/editor";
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

test("non-ripple ends respect both travel floors and duration caps", () => {
  const { forms } = sample();
  const plan = (target: number) => planBoundary(forms, 0, "end", target, { ripple: false });
  forms[0].travel = 1.23;
  forms[1].travel = 3.14;
  expect(plan(0)).toEqual({ duration: 1.23, travel: 1.23, time: 1.23, nextDuration: 14.77 });
  expect(plan(20)?.duration).toBeCloseTo(12.86);
  expect(plan(20)?.nextDuration).toBe(3.14);
  forms[0].travel = forms[1].travel = 0;
  expect(plan(0)?.duration).toBe(0.1);
  expect(plan(20)?.nextDuration).toBe(0.1);
  forms[1].duration = 3599;
  expect(plan(0)).toEqual({ duration: 7, travel: 0, time: 7, nextDuration: 3600 });
  expect(plan(4000)).toEqual({ duration: 3600, travel: 0, time: 3600, nextDuration: 7 });
  forms[1].travel = NaN;
  expect(plan(10)).toBeNull();
  expect(planBoundary(forms, 0, "end", 10)).toEqual({ duration: 10, travel: 0, time: 10 });
});

test("non-ripple keeps final resizing and travel handles independent", () => {
  const { forms } = sample();
  forms[5].travel = 4;
  expect(planBoundary(forms, 5, "end", 41.24, { ripple: false })).toEqual({
    duration: 1.2, travel: 1.2, time: 41.2,
  });
  expect(planBoundary(forms, 1, "travel", 14.36, { ripple: false })).toEqual({
    duration: 8, travel: 1.6, time: 14.4,
  });
});

test("snap uses raw distance including both tolerance edges and exact fractional time", () => {
  const { forms } = sample();
  forms[0].duration = 8.03;
  const options = { playhead: 12.345, tolerance: 0.1 };
  for (const target of [12.245, 12.445]) {
    const end = planBoundary(forms, 1, "end", target, options)!;
    expect(end).toEqual({ duration: 12.345 - 8.03, travel: 3, time: 12.345, snapped: true });
    const move = planBoundary(forms, 1, "travel", target, { ...options, ripple: false })!;
    expect(move).toEqual({ duration: 8, travel: 8.03 + 8 - 12.345, time: 12.345, snapped: true });
  }
  expect(planBoundary(forms, 1, "end", 12.446, options)).toEqual({
    duration: 4.4, travel: 3, time: 8.03 + 4.4,
  });
});

test("infeasible or invalid snap candidates fall back to ordinary rounding and clamping", () => {
  const { forms } = sample();
  for (const [kind, playhead] of [
    ["travel", 7.99], ["travel", 16.01], ["end", 10.99], ["end", 21.01],
  ] as const) {
    const target = playhead + 0.08;
    expect(planBoundary(forms, 1, kind, target, { ripple: false, playhead, tolerance: 0.1 }))
      .toEqual(planBoundary(forms, 1, kind, target, { ripple: false }));
  }
  for (const options of [
    { playhead: NaN, tolerance: 1 }, { playhead: 12.34, tolerance: Infinity },
    { playhead: 12.34, tolerance: -1 }, { tolerance: 1 },
  ]) expect(planBoundary(forms, 1, "end", 12.34, options))
    .toEqual(planBoundary(forms, 1, "end", 12.34));
});

test("a snapped non-ripple edit preserves later cues and saves both durations through history", async () => {
  const data = sample();
  const { id } = await library.create({ data });
  await init();
  const plan = planBoundary(get().data.forms, 1, "end", 18.39, {
    ripple: false, playhead: 18.375, tolerance: 0.02,
  })!;
  expect(plan).toEqual({
    duration: 10.375, nextDuration: 5.625, travel: 3, time: 18.375, snapped: true,
  });
  expect(get().data).toEqual(data);
  edit(({ forms }) => {
    forms[1].duration = plan.duration;
    forms[2].duration = plan.nextDuration!;
  });
  const changed = structuredClone(data);
  changed.forms[1].duration = 10.375;
  changed.forms[2].duration = 5.625;
  expect(get().data).toEqual(changed);
  for (let i = 3; i <= data.forms.length; i++)
    expect(start(i, get().data)).toBe(start(i, data));
  historyStep();
  expect(get().data).toEqual(data);
  historyStep(true);
  expect(get().data).toEqual(changed);
  await listProjects();
  expect((await library.open(id)).data).toEqual(changed);
});

test.each([true, false])("previous End keeps the snapped beat through history with Shift later %s", async (ripple) => {
  await library.create({ data: sample() });
  await init();
  seek(10.37);
  const plan = planBoundary(get().data.forms, 0, "end", 10.38, {
    ripple, playhead: get().time, tolerance: 0.02,
  })!;
  expect(plan.snapped).toBe(true);
  edit(({ forms }) => {
    forms[0].duration = plan.duration;
    if (plan.nextDuration !== undefined) forms[1].duration = plan.nextDuration;
  }, "playhead");
  expect(start(1)).toBe(10.37);
  expect(get()).toMatchObject({ time: 10.37, index: 1 });
  historyStep();
  expect(start(1)).toBe(8);
  expect(get()).toMatchObject({ time: 10.37, index: 1 });
  historyStep(true);
  expect(start(1)).toBe(10.37);
  expect(get()).toMatchObject({ time: 10.37, index: 1 });
  await listProjects();
});
