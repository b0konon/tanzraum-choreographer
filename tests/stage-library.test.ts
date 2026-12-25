import "fake-indexeddb/auto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Dialogs } from "../src/Dialogs";
import { edit, get, historyStep, set, useEditor, type Panel } from "../src/editor";
import { sample } from "../src/model";
import { newRoutine, numberedDancers } from "../src/newRoutine";
import { draftOf } from "../src/StageFields";
import {
  applyStage,
  StageEntry,
  stageFailure,
  StageLibrary,
} from "../src/StageLibrary";
import { StagePickerFields, type Stages } from "../src/StagePicker";
import {
  deleteStage,
  listStages,
  saveStage,
  updateStage,
  type SavedStage,
} from "../src/stages";

const theatre: SavedStage = {
  id: 1,
  name: "Theatre",
  stage: { width: 14, depth: 10, speed: 2.5, spacing: 1 },
  updated: 1,
};
const studio = { width: 9, depth: 6, speed: 1.8, spacing: 0.7 };
const nothing = () => {};
const button = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0];
const values = (html: string) =>
  ["width", "depth", "speed", "spacing"].map(
    (key) =>
      html
        .match(new RegExp(`<input[^>]*name="${key}"[^>]*>`))?.[0]
        .match(/ value="([^"]*)"/)?.[1],
  );
const entry = (part: object = {}) =>
  renderToStaticMarkup(
    createElement(StageEntry, {
      saved: theatre,
      stages: [theatre],
      data: sample(),
      index: 0,
      settings: studio,
      mode: "preview",
      onMode: nothing,
      onApply: nothing,
      onRename: nothing,
      onUpdate: nothing,
      onDelete: nothing,
      ...part,
    }),
  );
const library = (settings = studio) =>
  renderToStaticMarkup(createElement(StageLibrary, { settings }));
const picker = (stages: Stages, chosen: SavedStage | null = null) =>
  renderToStaticMarkup(
    createElement(StagePickerFields, {
      stages,
      chosen,
      draft: draftOf(chosen?.stage ?? studio),
      choose: nothing,
      write: nothing,
      retry: nothing,
    }),
  );
/** Server rendering reads the store's initial state. */
function dialog(panel: Panel, data = sample()) {
  Object.assign(useEditor.getInitialState(), { data, index: 0, panel });
  return renderToStaticMarkup(createElement(Dialogs, { findings: [] }));
}

beforeEach(() => {
  // No project is open here, so autosave reports a failure once.
  vi.stubGlobal("alert", nothing);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const { id } of await listStages()) await deleteStage(id);
});

test("both dialogs keep manual fields for all four settings", () => {
  expect(values(dialog("newProject"))).toEqual(["10", "7", "2", "0.8"]);
  const html = dialog("dimensions", { ...sample(), stage: studio });
  expect(values(html)).toEqual(["9", "6", "1.8", "0.7"]);
  expect(html).toContain("Saved stages");
  for (const page of [html, dialog("newProject"), dialog("quality")])
    expect(page.match(/<form/g)).toHaveLength(1);
});

test("applying copies the settings, keeps percentages and undoes in one step", () => {
  const data = sample(),
    before = structuredClone(data);
  set({ data, index: 2, past: [], future: [], panel: "dimensions" });
  applyStage(theatre);
  expect(get().data).toEqual({ ...before, stage: theatre.stage });
  expect(get().data.stage).not.toBe(theatre.stage);
  expect(get()).toMatchObject({ index: 2, panel: null });
  expect(get().past).toHaveLength(1);
  applyStage(theatre);
  expect(get().past).toHaveLength(1);
  historyStep();
  expect(get().data).toEqual(before);
  historyStep(true);
  expect(get().data.stage).toEqual(theatre.stage);
});

test("projects and saved stages never change each other", async () => {
  const saved = await saveStage("Theatre", theatre.stage);
  const [listed] = await listStages();
  const other = newRoutine({
    title: "New",
    stage: listed.stage,
    dancers: numberedDancers(3),
  });
  set({ data: sample(), index: 0, past: [], future: [], panel: null });
  applyStage(listed);
  edit((d) => (d.stage!.width = 30));
  expect(other.stage).toEqual(theatre.stage);
  expect((await listStages())[0].stage).toEqual(theatre.stage);
  await updateStage(saved.id, studio);
  await deleteStage(saved.id);
  expect(get().data.stage).toEqual({ ...theatre.stage, width: 30 });
  expect(other.stage).toEqual(theatre.stage);
});

test("a preview shows the current formation at the saved proportions", () => {
  const html = entry();
  expect(html).toContain("14 × 10 m · 2.5 m/s · 1 m gap");
  expect(html.match(/<circle [^>]*data-index/g)).toHaveLength(8);
  expect(html).toMatch(/<rect width="100" height="71\.42/);
  expect(button(html, "stage-1-apply")).not.toContain("disabled");
  const used = entry({ data: { ...sample(), stage: theatre.stage } });
  expect(used).toContain("already uses these settings");
  expect(button(used, "stage-1-apply")).toContain("disabled");
});

test("saving and updating need valid settings that differ", () => {
  expect(button(library(), "saveStage")).not.toContain("disabled");
  expect(button(entry(), "stage-1-update")).not.toContain("disabled");
  const bad = { ...studio, depth: 0 };
  expect(library(bad)).toContain("Stage depth (m) must be between");
  expect(button(library(bad), "saveStage")).toContain("disabled");
  for (const settings of [bad, theatre.stage])
    expect(button(entry({ settings }), "stage-1-update")).toContain("disabled");
});

test("replacing and deleting ask first", () => {
  const update = entry({ mode: "update" });
  expect(update).toContain("Replace the settings in “Theatre”?");
  expect(update).toContain("<b>14 × 10 m</b> 2.5 m/s · 1 m gap");
  expect(update).toContain("<b>9 × 6 m</b> 1.8 m/s · 0.7 m gap");
  const remove = entry({ mode: "delete", failure: "Gone" });
  expect(remove).toContain("Delete “Theatre”?");
  expect(remove).toContain("Projects that used it keep their settings.");
  expect(remove).toMatch(/role="alert">Gone/);
});

test("nothing in the library can submit, block or add to the dialog's form", () => {
  const html = [
    library(),
    ...[null, "preview", "rename", "update", "delete"].map((mode) =>
      entry({ mode }),
    ),
  ].join("");
  expect(html).not.toContain("<form");
  for (const tag of html.match(/<button[^>]*>/g)!)
    expect(tag).toContain('type="button"');
  const inputs = html.match(/<input[^>]*>/g)!;
  expect(inputs).toHaveLength(2);
  for (const tag of inputs)
    expect(tag).not.toMatch(/ (name|required|pattern|maxLength)=?/i);
});

test("a new project can start from a saved stage", () => {
  const plain = picker([theatre]);
  expect(plain).toContain('<option value="" selected="">Set by hand</option>');
  expect(plain).toContain('<option value="1">Theatre · 14 × 10 m</option>');
  expect(plain).not.toContain("stageChosen");
  const chosen = picker([theatre], theatre);
  expect(values(chosen)).toEqual(["14", "10", "2.5", "1"]);
  expect(chosen).toContain("The project gets its own copy.");
  // The dialog's form must only receive the four settings.
  expect(chosen.match(/<select[^>]*>/)![0]).not.toContain("name=");
});

test.each([
  ["loading", "Loading saved stages"],
  [[], "No saved stages yet"],
  ["failed", "Couldn&#x27;t load your saved stages"],
] as [Stages, string][])("manual setup works while stages are %j", (stages, text) => {
  const html = picker(stages);
  expect(html).toContain(text);
  expect(html).not.toContain("<select");
  expect(values(html)).toEqual(["9", "6", "1.8", "0.7"]);
  expect(html.includes('id="retryStages"')).toBe(stages === "failed");
});

test("technical storage errors become advice", () => {
  expect(stageFailure(Error("Plain"))).toBe("Plain");
  expect(stageFailure(new DOMException("…", "QuotaExceededError"))).toContain(
    "free space",
  );
});
