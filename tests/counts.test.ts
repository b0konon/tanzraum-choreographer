import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { deleteCount, saveCount, saveCounts } from "../src/countActions";
import { countAt, nextCount } from "../src/counts";
import {
  edit,
  get,
  historyStep,
  init,
  listProjects,
  seek,
  set,
} from "../src/editor";
import { sample, type Routine } from "../src/model";
import { library, projectFiles, validateRoutine } from "../src/storage";

test("lookup includes the current tap, suggestions use only earlier taps", () => {
  const data = sample();
  expect(countAt(data, 0)).toBeUndefined();
  expect(nextCount(data, 0)).toBe(1);
  const a = { id: "a", time: 0.125, count: 3 };
  const b = { id: "b", time: 14.234567, count: 8 };
  data.counts = [a, b];
  expect(countAt(data, 0)).toBeUndefined();
  expect(nextCount(data, a.time)).toBe(1);
  expect(countAt(data, a.time)).toBe(a);
  expect(countAt(data, 14)).toBe(a);
  expect(countAt(data, b.time)).toBe(b);
  expect(nextCount(data, b.time)).toBe(4);
  expect(nextCount(data, 16)).toBe(1);
  expect(countAt(data, 47)).toBe(b);
});

test("project imports normalize counts and reject malformed or duplicate records", async () => {
  const a = { id: "a", time: 0, count: 1 };
  const b = { id: "b", time: 2, count: 7 };
  for (const counts of [
    null,
    {},
    [null],
    [a, { ...b, id: "a" }],
    [a, { ...b, time: 0 }],
    ...[
      { id: " " },
      { id: 1 },
      { time: -1 },
      { time: Infinity },
      { count: 0 },
      { count: 9 },
      { count: 1.5 },
      { note: null },
      { note: "x".repeat(121) },
    ].map((change) => [{ ...a, ...change }]),
  ])
    expect(() => validateRoutine({ ...sample(), counts } as Routine)).toThrow();

  const open = (data: Routine) =>
    projectFiles.open(new Blob([JSON.stringify(data)]));
  expect((await open(sample())).data).toEqual(sample());
  const counts = [
    { ...b, note: "  turn  " },
    { ...a, note: " " },
  ];
  expect((await open({ ...sample(), counts })).data.counts).toEqual([
    a,
    { ...b, note: "turn" },
  ]);
});

describe("count editing", () => {
  beforeEach(async () => {
    await library.create({ data: sample() });
    await init();
  });

  afterEach(async () => {
    await listProjects();
  });

  test("one batch is one undo step and preserves the playhead and IDs", async () => {
    seek(18.123456);
    const first = { time: 0, count: 8 };
    const last = { time: 48, count: 1, note: "x".repeat(120) };
    expect(saveCounts([{ ...last, note: last.note + " " }, first])).toBeNull();
    const counts = get().data.counts!;
    expect(counts).toMatchObject([first, last]);
    expect(counts[0].id).not.toBe(counts[1].id);
    historyStep();
    expect(get().data.counts).toBeUndefined();
    historyStep(true);
    expect(get().data.counts).toEqual(counts);
    expect(get().time).toBe(18.123456);
    expect(saveCount({ ...counts[1], time: 0 })).toBeTruthy();
    expect(saveCount({ ...counts[1], note: " " + last.note })).toBeNull();
    expect(get().past).toHaveLength(1);
    const moved = { ...counts[0], time: 48.123456, note: "jump" };
    set({ duration: 50 });
    expect(saveCount({ ...moved, note: " jump " })).toBeNull();
    expect(get().data.counts).toEqual([counts[1], moved]);
    deleteCount(counts[1].id);
    expect((await listProjects())[0].data.counts).toEqual([moved]);
    deleteCount(moved.id);
    expect(get().data.counts).toBeUndefined();
    historyStep();
    expect(get().data.counts).toEqual([moved]);
    expect(get().time).toBe(18.123456);
  });

  test("invalid taps reject the whole batch without changing history", () => {
    const saved = { time: 1, count: 2 };
    expect(saveCount(saved)).toBeNull();
    const before = get();
    const tap = { time: 2, count: 3 };
    for (const invalid of [
      saved,
      tap,
      { ...tap, time: 49 },
      { ...tap, time: NaN },
      { time: 3, count: 2.5 },
      { ...saved, time: 3, note: "x".repeat(121) },
    ])
      expect(saveCounts([tap, invalid])).toBeTruthy();
    expect(saveCount({ ...tap, id: "gone" })).toBeTruthy();
    deleteCount("gone");
    expect(saveCounts([])).toBeNull();
    expect(get()).toBe(before);
  });

  test("shortening preserves absolute counts through export and note edits", async () => {
    saveCount({ time: 48, count: 5 });
    edit((data) => data.forms.pop());
    const marker = get().data.counts![0];
    expect(saveCount({ ...marker, time: 47 })).toBeTruthy();
    expect(saveCount({ ...marker, note: " finish " })).toBeNull();
    const file = await projectFiles.save({ data: get().data });
    expect((await projectFiles.open(file)).data.counts).toEqual([
      { ...marker, time: 48, note: "finish" },
    ]);
  });
});
