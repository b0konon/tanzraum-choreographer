import "fake-indexeddb/auto";
import { afterEach, expect, test } from "vitest";
import { defaultStage } from "../src/formations";
import type { Formation, Point } from "../src/model";
import {
  deletePreset,
  listPresets,
  presetPlan,
  savePreset,
  type Preset,
} from "../src/presets";

afterEach(async () => {
  for (const preset of await listPresets()) await deletePreset(preset.id);
});

test("stores independent snapshots with only percentage coordinates", async () => {
  const point: Point = [0, 100];
  Object.assign(point, { dancer: "A" });
  const input = [point];
  const pending = savePreset("  Corner  ", input);
  point[0] = 50;
  input.push([1, 2]);
  const saved = await pending;
  expect(saved).toEqual({
    id: expect.any(Number),
    updated: expect.any(Number),
    name: "Corner",
    points: [[0, 100]],
  });
  expect(saved.points[0]).not.toHaveProperty("dancer");
  saved.points[0][1] = 0;
  const [stored] = await listPresets();
  expect(stored.points).toEqual([[0, 100]]);
  stored.points.pop();
  expect((await listPresets())[0].points).toEqual([[0, 100]]);
});

test("serializes competing names and guards updates and deletion", async () => {
  const results = await Promise.allSettled([
    savePreset("Café", [[1, 2]]),
    savePreset(" CAFE\u0301 ", [[3, 4]]),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const [first] = await listPresets();
  const second = await savePreset("Line", [[50, 50]]);
  await expect(savePreset("LINE", [[0, 0]], first.id)).rejects.toThrow(/exists/);
  const edited = await savePreset("café", [[5, 6]], first.id);
  expect(edited.id).toBe(first.id);
  expect(await listPresets()).toContainEqual(edited);
  await deletePreset(first.id);
  await expect(deletePreset(first.id)).rejects.toThrow(/no longer/);
  await expect(savePreset("Lost", [[1, 2]], first.id)).rejects.toThrow(/no longer/);
  expect(await listPresets()).toEqual([second]);
});

test("rejects malformed, sparse, offstage and oversized presets", async () => {
  for (const name of [" ", "a".repeat(81)])
    await expect(savePreset(name, [[0, 0]])).rejects.toThrow(/name/);
  const full = Array<Point>(60).fill([12.5, 88]);
  for (const points of [
    [], [...full, [0, 0]], Array(1), [[0]], [[0, 1, 2]], [[-1, 0]],
    [[0, 101]], [[NaN, 0]], [[0, Infinity]], [["5", 2]],
  ])
    await expect(savePreset("Test", points as Point[])).rejects.toThrow(/position/);
  expect(await listPresets()).toEqual([]);
  expect((await savePreset("Full", full)).points).toEqual(full);
});

const form: Formation = {
  name: "Start", note: "", duration: 4, travel: 1,
  points: [[0, 0], [30, 40], [20, 10], [100, 100], [90, 60]],
  locked: [false, true, false, false, false],
  wings: [null, null, "left", null, "right"],
};
const preset: Preset = {
  id: 1, name: "Corners", updated: 1, points: [[100, 0], [0, 100]],
};

test("minimizes physical travel across unlocked onstage slots only", () => {
  const before = structuredClone({ form, preset });
  const wide = presetPlan(form, defaultStage, preset);
  expect(wide).toEqual({
    error: null,
    points: [[0, 100], [30, 40], [20, 10], [100, 0], [90, 60]],
  });
  const deep = presetPlan(form, { ...defaultStage, depth: 20 }, preset);
  expect(deep.points).toEqual([[100, 0], [30, 40], [20, 10], [0, 100], [90, 60]]);
  wide.points.forEach((point) => point.fill(42));
  expect({ form, preset }).toEqual(before);
});

test("returns a detached unchanged roster for invalid or incompatible geometry", () => {
  for (const points of [[[0, 0]], [[0, 1], [1, NaN]], []]) {
    const plan = presetPlan(form, defaultStage, { ...preset, points: points as Point[] });
    expect(plan.error).toBeTruthy();
    expect(plan.points).toEqual(form.points);
    plan.points.forEach((p, i) => expect(p).not.toBe(form.points[i]));
  }
});
