import "fake-indexeddb/auto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import {
  DeleteButton,
  DeletedNotice,
  deleteFormation,
  useNews,
} from "../src/DeleteTools";
import {
  get,
  historyStep,
  init,
  listProjects,
  seek,
  select,
  set,
  start,
  useEditor,
} from "../src/editor";
import { sample, type Routine } from "../src/model";
import { library } from "../src/storage";

// Six formations of 8 seconds with everything a formation can hold.
function routine(): Routine {
  const data = sample();
  data.forms.forEach((form, i) => {
    form.controls = form.points.map((_, k) => (k % 2 ? null : [40 + i, k]));
    form.timings = form.points.map((_, k) => (k % 3 ? null : [0.1, 0.9]));
    form.facing = form.points.map((_, k) => (k % 2 ? 90 : null));
    form.locked = form.points.map((_, k) => k === 2);
    form.wings = form.points.map((_, k) => (k === 7 ? "left" : null));
  });
  data.markers = [{ id: "m", name: "Chorus", start: 20, end: 44 }];
  data.cues = [{ id: "c", text: "Turn", start: 21, end: 22, target: "all" }];
  data.counts = [{ id: "n", time: 47, count: 1 }];
  return data;
}
let id: number;
beforeEach(async () => {
  ({ id } = await library.create({ data: routine() }));
  await init();
});

/** Server rendering reads the initial state of a store. */
function render(component: () => ReturnType<typeof DeletedNotice>) {
  Object.assign(useEditor.getInitialState(), get());
  Object.assign(useNews.getInitialState(), useNews.getState());
  return renderToStaticMarkup(createElement(component));
}
const button = () =>
  render(() => createElement(DeleteButton, { id: "removeFormation" }));

test("deleting pauses and selects the formation that follows", async () => {
  const before = get().data;
  seek(18);
  set({ playing: true });
  deleteFormation();
  const { data, index, time, playing, past } = get();
  expect(data.forms.map((f) => f.name)).toEqual(
    before.forms.filter((_, i) => i !== 2).map((f) => f.name),
  );
  expect({ index, time, playing }).toEqual({
    index: 2,
    time: 16,
    playing: false,
  });
  expect(past).toHaveLength(1);
  // The previous move leads somewhere new. Every other one stays custom.
  expect(data.forms[1].controls).toBeUndefined();
  expect(data.forms[1].timings).toBeUndefined();
  expect(data.forms[2]).toEqual(before.forms[3]);
  await listProjects();
  expect((await library.open(id)).data).toEqual(data);
});

test("one undo step restores all of it", () => {
  select(2);
  deleteFormation();
  const after = get().data;
  historyStep();
  expect(get().data).toEqual(routine());
  expect(get()).toMatchObject({ index: 2, time: 16, past: [] });
  historyStep(true);
  expect(get().data).toEqual(after);
});

test("deleting the final formation selects the new last one", () => {
  select(5);
  deleteFormation();
  expect(get()).toMatchObject({ index: 4, time: 32 });
  expect(get().data.forms).toHaveLength(5);
});

test("song times stay put while later formations move up", () => {
  const { markers, cues, counts } = get().data;
  set({ loopA: 30, loopB: 47, rangeLoop: true });
  select(1);
  deleteFormation();
  expect(start(2)).toBe(16);
  expect(get().data).toMatchObject({ markers, cues, counts });
  // B now lies past the end of the 40 second routine.
  expect(get()).toMatchObject({ loopA: 30, loopB: null, rangeLoop: false });
});

test("the last remaining formation stays and the button says why", () => {
  while (get().data.forms.length > 1) deleteFormation();
  const { data, past } = get();
  deleteFormation();
  expect(get()).toMatchObject({ data, past });
  expect(button()).toContain('aria-disabled="true"');
  expect(button()).toContain('title="Keep at least one formation."');
  expect(render(DeletedNotice)).toContain("Keep at least one formation.");
});

test("the button names the selected formation", () => {
  select(2);
  expect(button()).toContain('aria-label="Delete formation 3, Circle"');
  expect(button()).toContain('aria-disabled="false"');
});

test("the notice offers undo only until something else changes", () => {
  select(2);
  deleteFormation();
  const shown = render(DeletedNotice);
  expect(shown).toContain("Deleted “Circle”.");
  expect(shown).toContain('id="undoDelete"');
  historyStep();
  expect(render(DeletedNotice)).not.toContain("undoDelete");
});
