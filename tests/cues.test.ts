import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { planCast } from "../src/castVariation";
import { deleteCue, saveCue } from "../src/cueActions";
import { cueLabel, rehearsalCues } from "../src/cues";
import { get, historyStep, init, listProjects, seek } from "../src/editor";
import { deleteGroup, saveGroup } from "../src/groups";
import { sample, type Routine, type StepCue } from "../src/model";
import { library, projectFiles, validateRoutine } from "../src/storage";

function cue(id: string, target: StepCue["target"], start = 1): StepCue {
  return { id, target, start, end: start + 2, text: "Turn" };
}

function routine(): Routine {
  return {
    ...sample(),
    groups: [{ id: "g", name: "Pair", members: [0, 2] }],
    cues: [
      cue("a", "all"),
      cue("b", { dancer: 0 }),
      cue("c", { group: "g" }),
      cue("d", { dancer: 1 }, 2),
      cue("e", { dancer: 2 }, 3),
      cue("f", "all", 3),
    ],
  };
}

test("rehearsal includes overlaps and the first visible future ties at exact boundaries", () => {
  const data = routine();
  const [a, b, c, d, e, f] = data.cues!;
  expect(rehearsalCues(data, 1)).toEqual({ current: [a, b, c], next: [d] });
  expect(rehearsalCues(data, 1, 0)).toEqual({ current: [a, b, c], next: [f] });
  expect(rehearsalCues(data, 2, 2)).toEqual({ current: [a, c], next: [e, f] });
  expect(rehearsalCues(data, 3, 1)).toEqual({ current: [d, f], next: [] });
  expect(rehearsalCues(data, 5)).toEqual({ current: [], next: [] });
});

test("alternate casts inherit role cues, drop absent roles and prune empty groups", () => {
  const source = routine();
  const { data } = planCast(source, "Tour", [
    { index: 0 },
    { index: 1 },
    { index: 2, substitute: { name: "Sam", color: "#123456" } },
  ]);
  expect(data!.cues!.map((c) => cueLabel(data!, c))).toEqual([
    "Everyone",
    "Pair",
    "Sam",
    "Everyone",
  ]);
  expect(rehearsalCues(data!, 3, 0).current.map((c) => c.id)).toEqual([
    "e",
    "f",
  ]);
  const smaller = planCast(source, "Solo", [{ index: 0 }, { index: 2 }]).data!;
  expect(smaller.cues!.map((c) => c.id)).toEqual(["a", "d", "f"]);
  expect(source).toEqual(routine());
});

test("invalid cue imports fail and archives retain absolute times beyond the routine", async () => {
  const base = cue("a", "all");
  for (const cues of [
    null,
    {},
    [null],
    [base, base],
    ...[
      { id: " " },
      { id: 1 },
      { text: " " },
      { text: "x".repeat(301) },
      { text: 0 },
      { start: -1 },
      { start: NaN },
      { end: Infinity },
      { end: undefined },
      { end: 1.099 },
      ...[
        null,
        "everyone",
        {},
        { dancer: 8 },
        { dancer: 0.1 },
        { group: "missing" },
        { group: "g", dancer: 0 },
      ].map((target) => ({ target })),
    ].map((change) => [{ ...base, ...change }]),
  ])
    expect(() => validateRoutine({ ...routine(), cues } as Routine)).toThrow(
      /cue/,
    );
  const data = routine();
  data.cues!.unshift({ ...cue("late", "all", 70), text: " Finish " });
  const file = await projectFiles.save({ data });
  expect((await projectFiles.open(file)).data.cues).toEqual([
    ...routine().cues!,
    { ...cue("late", "all", 70), text: "Finish" },
  ]);
});

test("cue and group edits share undo, preserve the playhead and reject stale edits", async () => {
  await library.create({ data: routine() });
  await init();
  try {
    seek(10);
    const input = { text: " x ", start: 0.2, end: 0.3, target: { dancer: 0 } };
    expect(saveCue({ ...input, id: "missing" })).toBeTruthy();
    expect(saveCue({ ...input, end: 49 })).toBeTruthy();
    expect(saveCue({ ...input, target: { group: "missing" } })).toBeTruthy();
    deleteCue("missing");
    expect(get().past).toHaveLength(0);
    expect(saveCue(input)).toBeNull();
    const first = get().data.cues![0];
    expect(first.text).toBe("x");
    expect(saveCue({ ...input, id: first.id })).toBeNull();
    expect(get().past).toHaveLength(1);
    expect(saveCue({ ...first, target: "all" })).toBeNull();
    deleteCue(first.id);
    historyStep();
    expect(get().data.cues![0].target).toBe("all");
    historyStep();
    expect(get().data.cues![0]).toEqual(first);
    saveGroup({ id: "g", name: "New", members: [1] });
    const group = get().data.cues!.find((c) => c.id === "c")!;
    expect(cueLabel(get().data, group)).toBe("New");
    expect(rehearsalCues(get().data, 1, 0).current).not.toContainEqual(group);
    expect(rehearsalCues(get().data, 1, 1).current).toContainEqual(group);
    deleteGroup("g");
    expect(get().data.cues).not.toContainEqual(group);
    historyStep();
    expect(get().data.cues).toContainEqual(group);
    expect(get().time).toBe(10);
  } finally {
    await listProjects();
  }
});
