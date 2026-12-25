import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { edit, get, historyStep, init, listProjects } from "../src/editor";
import { directions, removeDancer, sample } from "../src/model";
import { setFacing, setLocked } from "../src/selection";
import { library, projectFiles, validateRoutine } from "../src/storage";

test("facing is independent of positions and locks and clears per dancer", () => {
  const { forms } = sample();
  const form = forms[0];
  setLocked(form, [1], true);
  const original = structuredClone(form);
  setFacing(form, [0, 1], 180);
  setFacing(form, [1], 0);
  expect(form.facing?.slice(0, 3)).toEqual([180, 0, null]);
  expect(forms[1].facing).toBeUndefined();
  setFacing(form, [0], null);
  expect(form.facing?.[1]).toBe(0);
  setFacing(form, [1], null);
  expect(form).toStrictEqual(original);
});

test("removing a dancer preserves roster alignment in every formation", () => {
  const data = sample();
  data.forms[0].facing = [...directions];
  setFacing(data.forms[1], [2], 315);
  removeDancer(data, 1);
  expect(data.forms[0].facing?.slice(0, 2)).toEqual([0, 90]);
  expect(data.forms[1].facing?.slice(0, 2)).toEqual([null, 315]);
  expect(validateRoutine(data)).toBe(data);
});

test("one group turn survives undo, redo, autosave and file round trip", async () => {
  const { id } = await library.create({ data: sample() });
  await init();
  edit((d, i) => setFacing(d.forms[i], [0, 2], 225));
  const saved = get().data;
  expect(saved.forms[0].facing?.slice(0, 3)).toEqual([225, null, 225]);
  historyStep();
  expect(get().data.forms[0].facing).toBeUndefined();
  historyStep(true);
  expect(get().data).toEqual(saved);
  expect((await listProjects()).find((p) => p.id === id)?.data).toEqual(saved);
  const file = await projectFiles.save({ data: saved });
  expect((await projectFiles.open(file)).data).toEqual(saved);
});

test("legacy files and eight compass directions validate, malformed values fail", () => {
  const data = sample();
  expect(validateRoutine(data)).toBe(data);
  const form = data.forms[0];
  form.facing = [...directions];
  expect(validateRoutine(data)).toBe(data);
  for (const invalid of [null, 90, [0], ...[-45, 360, 12, "0", false].map(
    (v) => Array(data.dancers.length).fill(v),
  )]) {
    Object.assign(form, { facing: invalid });
    expect(() => validateRoutine(data)).toThrow();
  }
});
