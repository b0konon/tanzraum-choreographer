import "fake-indexeddb/auto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import { edit, get, historyStep, init, listProjects, seek, set, start } from "../src/editor";
import { sample, type Routine } from "../src/model";
import { planSplit, splitFormation } from "../src/split";
import { SplitButton, splitAtPlayhead } from "../src/SplitTools";
import { library, projectFiles, validateRoutine } from "../src/storage";

// Six formations of 8 seconds. All but the last travel for the final 3.
function routine(): Routine {
  const data = sample();
  data.forms.slice(0, 3).forEach((form, i) => {
    form.controls = form.points.map((_, k) => (k % 2 ? null : [40 + i, 10 * k]));
    form.timings = form.points.map((_, k) => (k % 3 ? null : [0.1 * i, 0.5 + 0.05 * k]));
    form.facing = form.points.map((_, k) => (k % 2 ? 90 : null));
    form.locked = form.points.map((_, k) => k === 2);
    form.wings = form.points.map((_, k) => (k === 7 ? "left" : null));
  });
  return data;
}
const cues = (data: Routine) => data.forms.map((_, i) => start(i, data));
const total = (data: Routine) => start(data.forms.length, data);
const reason = (time: number, index = 1, data = sample()) =>
  planSplit(data.forms, index, time).reason;
let id: number;

beforeEach(async () => {
  ({ id } = await library.create({ data: routine() }));
  await init();
});

test("a fractional split holds first and then makes the original move", () => {
  const before = get().data,
    [, original] = before.forms;
  seek(10.4375);
  splitAtPlayhead();
  const { data, index, time } = get(),
    [previous, first, second] = data.forms;
  expect({ index, time }).toEqual({ index: 2, time: 10.4375 });
  expect(cues(data)).toEqual([0, 8, 10.4375, 16, 24, 32, 40]);
  expect(total(data)).toBe(48);

  const { controls, timings, ...still } = original;
  expect(first).toEqual({ ...still, duration: 2.4375, travel: 0 });
  expect(second).toEqual({
    ...original, name: "Two Rows part 2", note: "", duration: 5.5625,
  });
  // The curves and timings into the split formation survive, as do the rest.
  expect(previous).toEqual(before.forms[0]);
  expect(data.forms.slice(3)).toEqual(before.forms.slice(2));
  expect(before).toEqual(routine());
});

test("both parts can be edited independently", () => {
  const data = routine();
  expect(splitFormation(data, 1, 10)).toBe(true);
  const [, first, second] = data.forms,
    kept = structuredClone(first);
  second.points[0][0] = 1;
  second.facing![0] = 180;
  second.locked![0] = true;
  second.wings![0] = "right";
  expect(first).toEqual(kept);
});

test("one undo step restores everything and leaves the playhead alone", () => {
  seek(10.4375);
  splitAtPlayhead();
  const after = get().data;
  expect(get().past).toHaveLength(1);
  // A second tap would leave an empty part.
  splitAtPlayhead();
  expect(get().data).toBe(after);
  expect(get().past).toHaveLength(1);
  historyStep();
  expect(get().data).toEqual(routine());
  expect(get()).toMatchObject({ time: 10.4375, index: 1, past: [] });
  historyStep(true);
  expect(get().data).toEqual(after);
  expect(get()).toMatchObject({ time: 10.4375, index: 2, future: [] });
});

test("a split is saved and survives an export", async () => {
  seek(10.4375);
  splitAtPlayhead();
  const { data } = get();
  await listProjects();
  expect((await library.open(id)).data).toEqual(data);
  expect((await projectFiles.open(await projectFiles.save({ data }))).data).toEqual(data);
});

test("the hold runs up to and including the start of travel", () => {
  expect(planSplit(sample().forms, 1, 13)).toEqual({ first: 5, second: 3 });
  expect(reason(13.001)).toContain("moving");
  expect(reason(15.99)).toContain("moving");
  const data = routine();
  splitFormation(data, 1, 13);
  expect(data.forms[2]).toMatchObject({ duration: 3, travel: 3 });
});

test("each part needs at least 0.1 s", () => {
  const still = sample();
  still.forms[1].travel = 0;
  expect(reason(8)).toContain("start");
  expect(reason(8.09)).toContain("start");
  // 8.1 - 8 is slightly under 0.1.
  expect(planSplit(still.forms, 1, 8.1)).toEqual({ first: 0.1, second: 8 - (8.1 - 8) });
  expect(planSplit(still.forms, 1, 15.9)).toMatchObject({ second: 0.1 });
  expect(reason(15.95, 1, still)).toContain("end");

  const { forms } = sample();
  forms[1].travel = 8;
  expect(planSplit(forms, 1, 8).reason).toContain("no hold");
  forms[1].travel = 7.95;
  expect(planSplit(forms, 1, 8.05).reason).toContain("too short");
  forms[1].duration = 0.15;
  forms[1].travel = 0;
  expect(planSplit(forms, 1, 8.1).reason).toContain("too short");
  expect(planSplit(forms, 9, 8).reason).toBeTruthy();
  expect(planSplit(forms, 1, NaN).reason).toBeTruthy();
});

test("the last formation holds throughout, even with travel left over", () => {
  const data = sample();
  data.forms[5].travel = 3;
  expect(reason(47.95, 5, data)).toContain("end");
  expect(reason(60, 5, data)).toContain("end"); // Longer music.
  expect(splitFormation(data, 5, 47)).toBe(true);
  expect(data.forms[5]).toMatchObject({ duration: 7, travel: 0 });
  expect(data.forms[6]).toMatchObject({ duration: 1, travel: 1 });
  expect(total(data)).toBe(48);
  validateRoutine(data);
});

test("repeated splits get distinct names", () => {
  const data = sample();
  splitFormation(data, 1, 12);
  splitFormation(data, 2, 12.5);
  splitFormation(data, 1, 10);
  expect(data.forms.slice(1, 5).map((form) => form.name)).toEqual([
    "Two Rows", "Two Rows part 4", "Two Rows part 2", "Two Rows part 3",
  ]);
});

test("odd decimals stay valid and keep every cue in place", () => {
  for (let i = 0; i < 2000; i++) {
    const data = sample();
    data.forms.forEach((form, k) => {
      form.duration = 0.3 + ((i * 7919 + k * 104729) % 9973) / 997;
      form.travel = form.duration * (((i * 31 + k * 17) % 100) / 100);
    });
    const before = structuredClone(data),
      index = i % 6,
      from = start(index, data),
      { duration, travel } = data.forms[index],
      // Include the exact start of travel.
      time = i % 4 ? from + duration * ((i % 97) / 97) : from + duration - travel;
    if (!splitFormation(data, index, time)) {
      expect(data).toEqual(before);
      continue;
    }
    validateRoutine(data);
    if (index < 5) expect(data.forms[index + 1].travel).toBe(travel);
    const expected = cues(before);
    expected.splice(index + 1, 0, time);
    [...cues(data), total(data)].forEach((cue, k) =>
      expect(cue).toBeCloseTo([...expected, total(before)][k], 7),
    );
  }
});

test("the button explains why it's unavailable", () => {
  const render = () => renderToStaticMarkup(createElement(SplitButton));
  set({ ...get(), time: 14, index: 1 });
  // Static rendering reads the store's initial state, at the very start.
  expect(render()).toContain('aria-disabled="true"');
  expect(render()).toContain("Too close to the start");
  const { data, past } = get();
  splitAtPlayhead();
  expect(get()).toMatchObject({ data, past });
  edit((d) => { d.forms[1].travel = 0; }, "playhead");
  splitAtPlayhead();
  expect(get().data.forms).toHaveLength(7);
});
