import "fake-indexeddb/auto";
import { beforeEach, expect, test } from "vitest";
import {
  activeId, edit, get, historyStep, init, listProjects, select, switchProject,
} from "../src/editor";
import { copyRange, pasteRange } from "../src/formationRanges";
import { removeDancer, sample, type Formation } from "../src/model";
import { library, projectFiles } from "../src/storage";

beforeEach(async () => {
  const data = sample();
  data.markers = [{ id: "cue", name: "Chorus", start: 39, end: 47 }];
  for (const [i, form] of data.forms.entries()) {
    form.note = "Cue " + i;
    form.locked = form.points.map((_, j) => j === 0);
    form.wings = form.points.map((_, j) => j === 1 ? "left" : null);
    form.facing = form.points.map((_, j) => j === 0 ? 45 : null);
    form.controls = form.points.map((_, j) =>
      j === 0 ? [[10, 20], [30, 40]] : j === 2 ? [60, 70] : null,
    );
    form.timings = form.points.map((_, j) => j === 0 ? [0.2, 0.8] : null);
  }
  await library.create({ data });
  await init();
});

function joined({ controls, timings, ...rest }: Formation) {
  return rest;
}

test("copy keeps redo available and each paste creates an independent sequence", async () => {
  const { forms, markers } = get().data;
  edit((draft) => { draft.title = "Renamed"; });
  historyStep();
  expect(copyRange(1, 2)).toBeNull();
  expect(get().past).toHaveLength(0);
  expect(get().future).toHaveLength(1);
  expect(get().rangeClipboard?.[0].points).not.toBe(forms[1].points);
  expect(pasteRange(2, 3, "after")).toBeNull();
  expect(get().data.forms).toEqual([
    ...forms.slice(0, 3), joined(forms[3]), forms[1], joined(forms[2]),
    ...forms.slice(4),
  ]);
  expect(get().index).toBe(4);
  expect(get().future).toHaveLength(0);
  expect(get().past).toHaveLength(1);
  edit((draft) => { draft.forms[4].points[0][0] = 77; });
  expect(pasteRange(0, 1, "before")).toBeNull();
  expect(get().data.forms.slice(0, 2)).toEqual([forms[1], joined(forms[2])]);
  expect(get().index).toBe(0);
  expect(get().data.markers).toEqual(markers);
  const stored = (await listProjects()).find((row) => row.id === activeId());
  expect(stored?.data).toEqual(get().data);
  const file = await projectFiles.save({ data: get().data });
  expect((await projectFiles.open(file)).data).toEqual(get().data);
});

test("cut and inclusive replacement each undo and redo in one step", () => {
  select(4);
  const original = get().data;
  const [a, b, c, d, e, f] = original.forms;
  expect(copyRange(1, 2, true)).toBeNull();
  const cut = get().data;
  expect(cut.forms).toEqual([joined(a), d, e, f]);
  expect(cut.markers).toEqual(original.markers);
  expect(get().index).toBe(1);
  historyStep();
  expect(get().data).toEqual(original);
  expect(get().index).toBe(4);
  historyStep(true);
  expect(get().data).toEqual(cut);
  expect(pasteRange(1, 3, "replace")).toBeNull();
  expect(get().data.forms).toEqual([joined(a), b, joined(c)]);
  expect(get().past).toHaveLength(2);
  historyStep();
  expect(get().data).toEqual(cut);
  historyStep(true);
  expect(get().data.forms).toEqual([joined(a), b, joined(c)]);
  expect(get().rangeClipboard).toEqual([b, c]);
});

test("mirroring leaves the clipboard intact for a subsequent ordinary paste", () => {
  const [a, b] = get().data.forms;
  copyRange(0, 1);
  expect(pasteRange(0, 5, "replace", true)).toBeNull();
  const [first, last] = get().data.forms;
  expect(first.points[0][0]).toBe(100 - a.points[0][0]);
  expect(first.wings?.[1]).toBe("right");
  expect(first.timings).toEqual(a.timings);
  expect(last.controls).toBeUndefined();
  expect(last.timings).toBeUndefined();
  expect(pasteRange(0, 1, "replace")).toBeNull();
  expect(get().data.forms).toEqual([a, joined(b)]);
});

test("invalid actions leave the clipboard, data and history untouched", () => {
  expect(pasteRange(0, 1, "before")).toBeTruthy();
  copyRange(1, 1);
  const state = get();
  for (const [first, last] of [[-1, 1], [1, 0], [1, 6], [0.5, 1], [0, NaN]]) {
    expect(copyRange(first, last, true)).toBeTruthy();
    expect(pasteRange(first, last, "replace")).toBeTruthy();
  }
  expect(copyRange(0, 5, true)).toBeTruthy();
  expect(get()).toBe(state);
});

test("storage duration limits apply without rounding or merging adjacent holds", () => {
  edit((draft) => {
    draft.forms[0].duration = 3600;
    draft.forms[1].duration = 0.1;
    draft.forms[1].travel = 0.1;
    draft.forms[2].duration = 3601;
  });
  expect(copyRange(0, 1)).toBeNull();
  expect(copyRange(2, 2, true)).toBeTruthy();
  expect(pasteRange(2, 2, "replace")).toBeNull();
  expect(get().data.forms.slice(2, 4).map((f) => f.duration)).toEqual([3600, 0.1]);
});

test("project activation and changes to roster size or order invalidate copies", async () => {
  copyRange(0, 1);
  await switchProject(() => library.create({ data: sample() }));
  expect(get().rangeClipboard).toBeNull();
  copyRange(0, 1);
  edit((draft) => { draft.dancers.reverse(); });
  expect(get().rangeClipboard).toBeNull();
  copyRange(0, 1);
  historyStep();
  expect(get().rangeClipboard).toBeNull();
  copyRange(0, 1);
  edit((draft) => removeDancer(draft, 1));
  historyStep();
  expect(pasteRange(0, 0, "before")).toBeTruthy();
});
