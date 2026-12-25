import { beforeEach, expect, test, vi } from "vitest";
import "fake-indexeddb/auto";
import {
  edit,
  get,
  init,
  historyStep,
  listProjects,
  select,
  seek,
  set,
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
test("edits keep image data out of structuredClone and isolate background settings across history", () => {
  edit((draft) => {
    draft.title = "Rehearsal";
  });
  expect(get().data).not.toHaveProperty("background");
  const src = "data:image/png;base64,AAAA";
  edit((draft) => {
    draft.background = { src, opacity: 0.4, fit: "contain" };
  });

  const clone = vi.spyOn(globalThis, "structuredClone");
  try {
    edit((draft) => {
      draft.forms[0].name = "Opening";
    });
    edit((draft) => {
      draft.background!.opacity = 0.8;
      draft.background!.fit = "cover";
    });
    for (const [value] of clone.mock.calls)
      expect(JSON.stringify(value)).not.toContain(src);
  } finally {
    clone.mockRestore();
  }

  historyStep();
  expect(get().data.background).toEqual({ src, opacity: 0.4, fit: "contain" });
  expect(get().data.forms[0].name).toBe("Opening");
  historyStep();
  expect(get().data.background).toEqual({ src, opacity: 0.4, fit: "contain" });
  historyStep();
  expect(get().data).not.toHaveProperty("background");
  historyStep(true);
  historyStep(true);
  historyStep(true);
  expect(get().data.background).toEqual({ src, opacity: 0.8, fit: "cover" });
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

test("boundary history follows the beat across formations and ordinary edits select starts", () => {
  seek(10.37);
  edit((d) => { d.forms[0].duration = 11; }, "playhead");
  expect(get()).toMatchObject({ time: 10.37, index: 0 });
  edit((d) => { d.forms[0].name = "Opening"; }, 2);
  expect(get()).toMatchObject({ time: 19, index: 2 });
  historyStep();
  expect(get()).toMatchObject({ time: 0, index: 0 });
  historyStep();
  expect(get()).toMatchObject({ time: 10.37, index: 1 });
  historyStep(true);
  expect(get()).toMatchObject({ time: 10.37, index: 0 });
  historyStep(true);
  expect(get()).toMatchObject({ time: 19, index: 2 });
});

test("boundary history clamps to the restored routine or longer audio", () => {
  seek(47.375);
  edit((d) => { d.forms[5].duration = 3; }, "playhead");
  expect(get()).toMatchObject({ time: 43, index: 5 });
  historyStep();
  expect(get()).toMatchObject({ time: 47.375, index: 5 });
  set({ duration: 46 });
  historyStep(true);
  expect(get()).toMatchObject({ time: 46, index: 5 });
  historyStep();
  set({ duration: 45 });
  historyStep(true);
  expect(get()).toMatchObject({ time: 45, index: 5 });
  set({ duration: 0 });
});
