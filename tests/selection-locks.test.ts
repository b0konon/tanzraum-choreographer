import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { edit, get, historyStep, init, listProjects } from "../src/editor";
import { removeDancer, sample } from "../src/model";
import { library, projectFiles, validateRoutine } from "../src/storage";
import {
  arrange,
  cycle,
  identity,
  movable,
  setLocked,
  transformGroup,
  translate,
} from "../src/selection";

test("locked dancers stay selectable but are excluded from movement and geometry", () => {
  const form = sample().forms[0];
  setLocked(form, [0, 3], true);
  expect(movable(form, [0])).toEqual([]);
  const ids = movable(form, [0, 1, 2, 3, 4]);
  expect(ids).toEqual([1, 2, 4]);
  const { points } = form;
  const stage = { width: 10, depth: 10, spacing: 1, speed: 1 };
  for (const result of [
    translate(points, ids, [-20, 10]),
    arrange(points, ids, "row"),
    arrange(points, ids, "spaceX"),
    arrange(points, movable(form, [0, 1, 2]), "swap"),
    transformGroup(points, ids, stage, { ...identity, flipX: true }),
    transformGroup(points, ids, stage, { ...identity, scaleX: 0.5 }),
    cycle(points, ids, 1),
  ]) {
    expect(result?.[0]).toEqual(points[0]);
    expect(result?.[3]).toEqual(points[3]);
    expect(result).not.toEqual(points);
  }
  expect(translate(points, ids, [-20, 10])[1]).toEqual([68, 23]);
  setLocked(form, [0], false);
  expect(movable(form, [0, 3])).toEqual([0]);
  setLocked(form, [3], false);
  expect(form.locked).toBeUndefined();
});

test("removal keeps locks aligned across formations", () => {
  const data = sample();
  setLocked(data.forms[0], [1, 3], true);
  setLocked(data.forms[1], [0, 2], true);
  removeDancer(data, 1);
  expect(data.forms[0].locked?.[2]).toBe(true);
  expect(data.forms[0].locked?.[1]).toBe(false);
  expect(data.forms[1].locked?.slice(0, 3)).toEqual([true, true, false]);
  expect(validateRoutine(data)).toBe(data);
});

test("one formation's locks survive history, autosave and export", async () => {
  const { id } = await library.create({ data: sample() });
  await init();
  edit((d, i) => setLocked(d.forms[i], [1, 2], true));
  const saved = get().data;
  expect(saved.forms[0].locked?.slice(0, 3)).toEqual([false, true, true]);
  expect(saved.forms[1].locked).toBeUndefined();
  historyStep();
  expect(get().data.forms[0].locked).toBeUndefined();
  historyStep(true);
  expect(get().data).toEqual(saved);
  expect((await listProjects()).find((p) => p.id === id)?.data).toEqual(saved);
  const file = await projectFiles.save({ data: saved });
  expect((await projectFiles.open(file)).data).toEqual(saved);
});

test("legacy formations remain valid and malformed locks fail import", () => {
  const data = sample();
  expect(validateRoutine(data)).toBe(data);
  data.forms[0].locked = [true];
  expect(() => validateRoutine(data)).toThrow();
  data.forms[0].locked = Array(data.dancers.length).fill(1);
  expect(() => validateRoutine(data)).toThrow();
});
