import { beforeEach, expect, test } from "vitest";
import "fake-indexeddb/auto";
import {
  edit,
  get,
  init,
  historyStep,
  listProjects,
  select,
  seek,
  start,
} from "../src/editor";
import { library } from "../src/storage";
import { sample } from "../src/model";

beforeEach(async () => {
  await library.create({ data: sample() });
  await init();
});

test("inserting a shape preserves earlier positions and supports undo, redo and autosave", async () => {
  const original = get().data;
  edit((d, i) => {
    d.forms.splice(i + 1, 0, { ...d.forms[i], name: "New" });
  }, 1);
  expect(get().index).toBe(1);
  expect(get().data.forms).toHaveLength(7);
  expect(original.forms).toHaveLength(6);
  historyStep();
  expect(get().data).toEqual(original);
  historyStep(true);
  expect(get().data.forms[1].name).toBe("New");
  expect(
    (await listProjects()).some((row) => row.data.forms[1].name === "New"),
  ).toBe(true);
});
test("selection follows time and clamps at either end", () => {
  select(-1);
  expect(get().time).toBe(0);
  seek(start(2) - 0.1);
  expect(get().index).toBe(1);
  seek(start(2));
  expect(get().index).toBe(2);
  seek(500);
  expect(get().time).toBe(48);
  expect(get().index).toBe(5);
});
