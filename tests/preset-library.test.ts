import "fake-indexeddb/auto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Dialogs } from "../src/Dialogs";
import { edit, get, historyStep, set, useEditor } from "../src/editor";
import { sample, type Point, type Routine } from "../src/model";
import { deletePreset, listPresets, savePreset, type Preset } from "../src/presets";
import {
  applyPreset,
  mismatch,
  presetFailure,
  PresetEntry,
  PresetLibrary,
  presetNameProblem,
  savedPoints,
} from "../src/PresetLibrary";

const row = (n: number): Point[] =>
  Array.from({ length: n }, (_, i) => [10 + i * 10, 40]);
const preset = (part: Partial<Preset> = {}): Preset => ({
  id: 1,
  name: "Row",
  points: row(8),
  updated: Date.now(),
  ...part,
});
/** Mia is locked and Leo waits in a wing, so six dancers can move. */
function held(): Routine {
  const data = sample();
  Object.assign(data.forms[0], {
    locked: data.dancers.map((_, i) => i === 0),
    wings: data.dancers.map((_, i) => (i === 1 ? "left" : null)),
    facing: data.dancers.map(() => 90),
    controls: data.dancers.map(() => [20, 30]),
    timings: data.dancers.map(() => [0.2, 0.8]),
  });
  return data;
}
const nothing = () => {};
const entry = (part: object = {}) =>
  renderToStaticMarkup(
    createElement(PresetEntry, {
      preset: preset(),
      presets: [preset()],
      data: sample(),
      index: 0,
      mode: "preview",
      onMode: nothing,
      onApply: nothing,
      onRename: nothing,
      onDelete: nothing,
      ...part,
    }),
  );
/** Server rendering reads the store's initial state. */
function library(data = sample()) {
  Object.assign(useEditor.getInitialState(), { data, index: 0 });
  return renderToStaticMarkup(createElement(PresetLibrary));
}
const button = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0];
const load = (data: Routine, index = 0) =>
  set({ data, index, past: [], future: [], panel: "suggest" });

beforeEach(() => {
  // No project is open here, so autosave reports a failure once.
  vi.stubGlobal("alert", nothing);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const { id } of await listPresets()) await deletePreset(id);
});

test("the suggestion dialog offers presets, even with everyone offstage", () => {
  const data = sample();
  Object.assign(useEditor.getInitialState(), { data, index: 0, panel: "suggest" });
  const render = () =>
    renderToStaticMarkup(createElement(Dialogs, { findings: [] }));
  expect(button(render(), "savedPresets")).toContain('aria-pressed="false"');
  data.forms[0].wings = data.dancers.map(() => "right");
  expect(render()).toContain("Bring at least one dancer onstage");
  expect(button(render(), "savedPresets")).toBeDefined();
});

test("saves only unlocked dancers onstage and says who is left out", () => {
  const data = held();
  expect(savedPoints(data.forms[0])).toEqual(data.forms[0].points.slice(2));
  const html = library(data);
  expect(html).toContain("Keeps 6 positions on this device for any project.");
  expect(html).toContain("Leaves out 1 locked dancer and 1 in the wings.");
  expect(library()).not.toContain("Leaves out");
});

test("saving is off when nobody is free or too many are", () => {
  const data = sample();
  data.forms[0].locked = data.dancers.map(() => true);
  expect(library(data)).toContain("Unlock a dancer");
  expect(button(library(data), "savePreset")).toContain("disabled");
  const big = sample();
  big.forms[0].points = Array(61).fill([50, 50]);
  expect(library(big)).toContain("This formation has 61.");
  expect(button(library(big), "savePreset")).toContain("disabled");
  expect(button(library(), "savePreset")).not.toContain("disabled");
});

test("name problems say what to change", () => {
  const presets = [preset(), preset({ id: 2, name: "Élan" })];
  expect(presetNameProblem("  ", presets)).toBe("Enter a name for the preset.");
  expect(presetNameProblem(` ${"x".repeat(80)} `, presets)).toBeNull();
  expect(presetNameProblem("x".repeat(81), presets)).toContain("81");
  expect(presetNameProblem(" rOW ", presets)).toContain("“Row” already exists");
  expect(presetNameProblem("e\u0301lan", presets)).toContain("“Élan”");
  expect(presetNameProblem("ROW", presets, 1)).toBeNull();
});

test("a count mismatch explains both numbers and how to fix it", () => {
  const form = held().forms[0];
  expect(mismatch(form, preset({ points: row(6) }))).toBeNull();
  expect(mismatch(form, preset({ points: row(5) }))).toBe(
    "“Row” has 5 positions, but “Opening V” has 6 unlocked dancers onstage. Lock 1 dancer or send one to a wing first.",
  );
  expect(mismatch(form, preset())).toContain(
    "Unlock 2 dancers or bring them back from a wing first.",
  );
  expect(mismatch(form, preset({ points: row(9) }))).toContain(
    "The cast needs at least 9 dancers.",
  );
  const html = entry({ preset: preset({ points: row(3) }) });
  expect(html).toContain("“Row” has 3 positions");
  expect(button(html, "preset-1-apply")).toContain("disabled");
});

test("a matching preset previews everyone and can be applied", () => {
  const html = entry({ data: held(), preset: preset({ points: row(6) }) });
  expect(html).toContain("Moves 6 dancers in “Opening V”");
  expect(html).toContain("Leaves 1 locked dancer and 1 in the wings in place.");
  expect(button(html, "preset-1-apply")).not.toContain("disabled");
  // Six saved spots in the thumbnail, then those and the locked dancer.
  expect(html.match(/<circle [^>]*data-index/g)).toHaveLength(13);
  const same = entry({ preset: preset({ points: sample().forms[0].points }) });
  expect(same).toContain("already uses these positions");
  expect(button(same, "preset-1-apply")).toContain("disabled");
});

test("applying changes only free positions and undoes in one step", () => {
  const data = held(),
    before = structuredClone(data);
  load(data);
  expect(applyPreset(preset({ points: row(6) }))).toBeNull();
  const { points, ...rest } = get().data.forms[0],
    { points: old, ...unchanged } = before.forms[0];
  expect(rest).toEqual(unchanged);
  expect(points.slice(0, 2)).toEqual(old.slice(0, 2));
  expect(points.slice(2).sort((a, b) => a[0] - b[0])).toEqual(row(6));
  expect(get().data.forms.slice(1)).toEqual(before.forms.slice(1));
  expect(get().past).toHaveLength(1);
  expect(get().panel).toBeNull();
  historyStep();
  expect(get().data).toEqual(before);
  historyStep(true);
  expect(get().data.forms[0].points).toEqual(points);
});

test("a mismatched preset changes nothing and adds no undo step", () => {
  const data = sample();
  load(data);
  expect(applyPreset(preset({ points: row(3) }))).toMatch(/must match/);
  expect(get().data).toBe(data);
  expect(get().past).toHaveLength(0);
});

test("a saved preset works in another project with its own cast and stage", async () => {
  await savePreset("Opening", savedPoints(sample().forms[0]));
  const other = sample();
  other.stage = { width: 20, depth: 9, speed: 2, spacing: 0.8 };
  other.dancers.forEach((d, i) => (d.name = "Guest " + i));
  load(other, 2);
  // Later edits to the source must not reach the stored copy.
  edit((d) => (d.forms[0].points[0] = [1, 1]));
  const [stored] = await listPresets();
  expect(applyPreset(stored)).toBeNull();
  const order = (points: Point[]) => points.map(String).sort();
  expect(order(get().data.forms[2].points)).toEqual(
    order(sample().forms[0].points),
  );
  expect(get().index).toBe(2);
});

test("nothing in the library can submit, block or add to the dialog's form", () => {
  const html = [
    library(),
    ...[null, "preview", "rename", "delete"].map((mode) => entry({ mode })),
  ].join("");
  expect(html).not.toContain("<form");
  for (const tag of html.match(/<button[^>]*>/g)!)
    expect(tag).toContain('type="button"');
  const inputs = html.match(/<input[^>]*>/g)!;
  expect(inputs).toHaveLength(2);
  for (const tag of inputs)
    expect(tag).not.toMatch(/ (name|required|pattern|maxLength)=?/i);
});

test("deletion asks first and a failed rename is tied to its field", () => {
  const remove = entry({ mode: "delete", failure: "The preset no longer exists." });
  expect(remove).toContain("Delete “Row”?");
  expect(remove).toContain("Formations that used it keep their positions.");
  expect(remove).toMatch(/role="alert">The preset no longer exists\./);
  const rename = entry({ mode: "rename", failure: "Taken" });
  expect(rename).toMatch(/aria-describedby="preset-1-nameProblem"/);
  expect(rename).toMatch(/id="preset-1-nameProblem" role="alert">Taken/);
});

test("technical storage errors become advice", () => {
  expect(presetFailure(Error("The preset no longer exists."))).toBe(
    "The preset no longer exists.",
  );
  expect(presetFailure(new DOMException("…", "QuotaExceededError"))).toContain(
    "free space",
  );
});
