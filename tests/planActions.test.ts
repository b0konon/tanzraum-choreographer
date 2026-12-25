import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { get, historyStep, init, listProjects, seek } from "../src/editor";
import { sample, type RehearsalPlan, type Routine } from "../src/model";
import { deletePlan, savePlan, togglePlanItem } from "../src/planActions";
import { library, projectFiles, validateRoutine } from "../src/storage";

function plan(): RehearsalPlan {
  return {
    id: "p",
    date: "2028-02-29",
    title: "Dress rehearsal",
    notes: "Bring shoes.\nCheck lighting.",
    items: [
      { text: "Warm up", done: true },
      { text: "Finale", done: false, start: 72.2, end: 72.3 },
    ],
  };
}

test("archives preserve dated plans beyond the timeline and accept older projects", async () => {
  for (const data of [sample(), { ...sample(), plans: [plan()] }]) {
    const file = await projectFiles.save({ data });
    expect((await projectFiles.open(file)).data).toEqual(data);
  }
  const maximum = {
    ...plan(),
    title: "x".repeat(100),
    notes: "x".repeat(3000),
    items: Array(100).fill({ text: "x".repeat(300), done: false }),
  };
  const plans = [maximum, { ...plan(), id: "other", items: [] }];
  expect(validateRoutine({ ...sample(), plans }).plans).toEqual(plans);
});

test("imports reject invalid plans, dates, duplicate IDs and malformed items", () => {
  const base = plan();
  const item = base.items[0];
  for (const plans of [
    null,
    {},
    [null],
    [base, base],
    ...[
      { id: " " },
      { id: 1 },
      { date: null },
      { date: "2027-02-29" },
      { date: "2028-04-31" },
      { date: "2028-1-01" },
      { date: "2028-13-01" },
      { title: " " },
      { title: "x".repeat(101) },
      { notes: null },
      { notes: "x".repeat(3001) },
      { items: null },
      { items: Array(101).fill(item) },
      ...[
        null,
        { text: "a" },
        { ...item, done: 1 },
        { ...item, text: " " },
        { ...item, text: "x".repeat(301) },
        ...[
          { start: 0 },
          { end: 1 },
          { start: null, end: 1 },
          { start: -1, end: 2 },
          { start: NaN, end: 2 },
          { start: 0, end: Infinity },
          { start: 1, end: 1.099 },
        ].map((times) => ({ ...item, ...times })),
      ].map((invalid) => ({ items: [invalid] })),
    ].map((change) => [{ ...base, ...change }]),
  ])
    expect(() => validateRoutine({ ...sample(), plans } as Routine)).toThrow(
      /plan/,
    );
});

test("plan edits isolate drafts, ignore stale actions and keep the playhead through undo", async () => {
  await library.create({ data: sample() });
  await init();
  try {
    seek(10.5);
    const input = { ...plan(), id: undefined, title: " Dress rehearsal " };
    expect(savePlan(plan())).toBeTruthy();
    expect(savePlan({ ...input, date: "2025-02-29" })).toBeTruthy();
    expect(get().past).toHaveLength(0);
    expect(savePlan(input)).toBeNull();
    const first = get().data.plans![0];
    input.items[0].done = false;
    expect(first).toEqual({ ...plan(), id: first.id });
    expect(savePlan(first)).toBeNull();
    deletePlan("missing");
    togglePlanItem("missing", 0);
    for (const index of [-1, 0.1, 2]) togglePlanItem(first.id, index);
    expect(get().past).toHaveLength(1);
    expect(savePlan({ ...first, notes: "Ready" })).toBeNull();
    togglePlanItem(first.id, 1);
    expect(get().data.plans![0].items[1].done).toBe(true);
    expect(first.items[1].done).toBe(false);
    deletePlan(first.id);
    expect(get().data.plans).toBeUndefined();
    historyStep();
    expect(get().data.plans![0].items[1].done).toBe(true);
    historyStep();
    expect(get().data.plans).toEqual([{ ...first, notes: "Ready" }]);
    historyStep();
    expect(get().data.plans).toEqual([first]);
    historyStep();
    expect(get().data.plans).toBeUndefined();
    historyStep(true);
    expect(get().data.plans).toEqual([first]);
    expect(get().time).toBe(10.5);
  } finally {
    await listProjects();
  }
});
