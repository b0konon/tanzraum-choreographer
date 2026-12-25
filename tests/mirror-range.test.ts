import { expect, test } from "vitest";
import { mirrorRange } from "../src/mirrorRange";
import { directions, sample, type Formation, type Point } from "../src/model";
import { pathPoint } from "../src/paths";
import { projectFiles, validateRoutine } from "../src/storage";
import { moveProgress } from "../src/timing";
import { stagePoints } from "../src/wings";

// Every optional field, with an S-curve, a bend and a straight path.
function sequence() {
  const data = sample();
  const [first, second] = data.forms;
  const rest = <T>(...values: T[]) => [
    ...values,
    ...Array<null>(data.dancers.length - values.length).fill(null),
  ];
  first.controls = rest<Point | [Point, Point]>(
    [[20, 0], [75, 100]],
    [60, 90],
  );
  first.timings = rest<[number, number]>([0.25, 0.75], [0, 0.5]);
  first.locked = first.points.map((_, i) => i < 2);
  first.wings = rest<"left" | "right">("left", "right");
  first.facing = [...directions];
  second.wings = rest<"left" | "right" | null>(null, null, "left");
  second.facing = rest<0 | 45>(45, 0);
  return data;
}

function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

test("mirrors positions, controls, wings and facing and keeps everything else", () => {
  const { forms } = sequence();
  const mirrored = mirrorRange(forms);
  expect(mirrored.map((f) => f.name)).toEqual(forms.map((f) => f.name));
  mirrored.forEach((form, i) =>
    expect(form.points).toEqual(forms[i].points.map(([x, y]) => [100 - x, y])),
  );
  const { points, controls, wings, facing, ...kept } = mirrored[0];
  expect(points.slice(0, 2)).toEqual([[88, 13], [12, 13]]); // Both locked.
  expect(controls?.slice(0, 3)).toEqual([[[80, 0], [25, 100]], [40, 90], null]);
  expect(wings?.slice(0, 3)).toEqual(["right", "left", null]);
  expect(facing).toEqual([0, 315, 270, 225, 180, 135, 90, 45]);
  expect(mirrored[1].facing?.slice(0, 3)).toEqual([315, 0, null]);
  const { name, note, duration, travel, locked, timings } = forms[0];
  expect(kept).toStrictEqual({ name, note, duration, travel, locked, timings });
});

test("the copy is deep and leaves its source alone", () => {
  const { forms } = sequence();
  const before = structuredClone(forms);
  const [copy] = mirrorRange(freeze(forms));
  copy.points[0][0] = 1;
  (copy.controls![0] as [Point, Point])[0][0] = 1;
  copy.timings![0]![0] = 0;
  copy.locked![0] = false;
  copy.wings![0] = null;
  copy.facing![0] = null;
  expect(forms).toStrictEqual(before);
  expect(mirrorRange([])).toEqual([]);
});

test("points shared by dancers, handles and formations mirror once", () => {
  const { forms } = sample();
  const shared: Point = [20, 30];
  forms[0].points[0] = forms[0].points[1] = forms[1].points[0] = shared;
  forms[0].controls = forms[0].points.map(() => [shared, shared]);
  const [a, b] = mirrorRange([forms[0], forms[1], forms[0]]);
  expect([a.points[0], a.points[1], b.points[0]]).toEqual(
    Array(3).fill([80, 30]),
  );
  expect(a.controls?.[0]).toEqual([[80, 30], [80, 30]]);
  expect(a.points[0]).not.toBe(a.points[1]);
});

test("mirroring twice restores the sequence", () => {
  const { forms } = sequence();
  // Fractional positions may differ in their last binary digits.
  const rounded = (list: Formation[]) =>
    JSON.parse(
      JSON.stringify(list, (_, v) =>
        typeof v === "number" ? Number(v.toFixed(9)) : v,
      ),
    );
  expect(rounded(mirrorRange(mirrorRange(forms)))).toEqual(rounded(forms));
});

test("timed paths, including wing crossings, stay reflected throughout travel", () => {
  const { forms } = sequence();
  const at = ([from, to]: Formation[], i: number, progress: number) =>
    pathPoint(
      stagePoints(from)[i],
      stagePoints(to)[i],
      from.controls?.[i],
      moveProgress(progress, from.timings?.[i]),
    );
  const mirrored = mirrorRange(forms);
  // Dancer 0 waits offstage until a quarter of the travel has passed.
  expect(at(forms, 0, 0.2)).toEqual([-10, 13]);
  expect(at(mirrored, 0, 0.2)).toEqual([110, 13]);
  for (const i of forms[0].points.keys())
    for (const progress of [0, 0.1, 0.3, 0.5, 0.65, 0.9, 1]) {
      const [x, y] = at(forms, i, progress),
        [mx, my] = at(mirrored, i, progress);
      expect(mx).toBeCloseTo(100 - x, 9);
      expect(my).toBeCloseTo(y, 9);
    }
});

test("absent optional fields stay absent and present ones stay independent", () => {
  const { forms } = sample();
  forms[1].facing = forms[1].points.map(() => null);
  const mirrored = mirrorRange(forms);
  mirrored.forEach((form, i) =>
    expect(Object.keys(form)).toEqual(Object.keys(forms[i])),
  );
  expect(mirrored[1].facing).toEqual(forms[1].facing);
});

test("mirrored sequences validate and survive project files", async () => {
  const data = sequence();
  data.forms[2].points[0] = [0, 100];
  data.forms[2].points[1] = [100, 0];
  data.forms.push(...mirrorRange(data.forms));
  expect(validateRoutine(data)).toBe(data);
  for (const file of [
    await projectFiles.save({ data }),
    new Blob([JSON.stringify(data)]),
  ])
    expect((await projectFiles.open(file)).data).toEqual(data);
});
