import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import { set, useEditor } from "../src/editor";
import {
  findProblem,
  MarkerControls,
  MarkerForm,
  MarkerList,
  newDraft,
  type Draft,
} from "../src/MarkerControls";
import { sample, type SongMarker } from "../src/model";
import { parseTime } from "../src/SongTime";

const at = (value: number) => ({ text: String(value), value });
const draft = (part: Partial<Draft> = {}): Draft => ({
  kind: "Section",
  name: "Chorus",
  start: at(10),
  end: at(20),
  ...part,
});
/** Server rendering reads the store's initial state. */
function state(markers?: SongMarker[], part = {}) {
  const next = { ...part, data: { ...sample(), markers } };
  Object.assign(useEditor.getInitialState(), next);
  set(next);
}
const nothing = () => {};
const list = () =>
  renderToStaticMarkup(
    createElement(MarkerList, { onEdit: nothing, onNew: nothing, onDone: nothing }),
  );
const form = (initial: Draft) =>
  renderToStaticMarkup(
    createElement(MarkerForm, { initial, onSaved: nothing, onDelete: nothing }),
  );
const rows = (html: string) => html.match(/<li>.*?<\/li>/gs)!;

beforeEach(() =>
  state(undefined, {
    time: 0,
    index: 0,
    loopA: null,
    loopB: null,
    rangeLoop: false,
  }),
);

test("times read as minutes and seconds or plain seconds", () => {
  expect(parseTime("1:23.4")).toBeCloseTo(83.4);
  expect(parseTime(" 01:05 ")).toBe(65);
  expect(parseTime("83,4")).toBe(83.4);
  expect(parseTime(".5")).toBe(0.5);
  for (const text of ["", "1:75", "-3", "1:2:3", "soon", "1e3", "."])
    expect(parseTime(text)).toBeNaN();
});

test("problems name the field and the way out", () => {
  const problem = (part: Partial<Draft>, previous?: SongMarker) =>
    findProblem(draft(part), 48, previous);
  expect(problem({})).toBeNull();
  expect(problem({ name: "  " })?.field).toBe("name");
  expect(problem({ name: "x".repeat(81) })?.text).toContain("80");
  expect(problem({ start: { text: "?", value: NaN } })).toEqual({
    field: "start",
    text: "Enter a time like 1:23.4, or seconds like 83.4.",
  });
  expect(problem({ end: at(60) })?.text).toBe("The timeline ends at 00:48.0.");
  expect(problem({ end: at(10.05) })).toEqual({
    field: "end",
    text: "The end has to be at least 0.1 s after the start at 00:10.0.",
  });
  // Decimal times a tenth apart are long enough.
  expect(problem({ start: at(0.7), end: at(0.8) })).toBeNull();
  // A bookmark ignores whatever the end field holds.
  expect(problem({ kind: "Bookmark", end: at(NaN) })).toBeNull();
});

test("a marker beyond the end keeps its times until they change", () => {
  const previous = { id: "a", name: "Encore", start: 60, end: 70 };
  const kept = draft({ start: at(60), end: at(70) });
  expect(findProblem(kept, 48, previous)).toBeNull();
  expect(findProblem({ ...kept, end: at(69) }, 48, previous)?.field).toBe("end");
  expect(findProblem(kept, 48)?.field).toBe("start");
});

test("new markers start from the playhead or the marked A–B", () => {
  set({ time: 12.345, index: 1 });
  expect(newDraft("Bookmark")).toMatchObject({
    name: "Bookmark 1",
    start: { text: "00:12.34", value: 12.345 },
  });
  expect(newDraft("Section")).toMatchObject({
    start: { value: 12.345 },
    end: { value: 16 },
  });
  set({ loopA: 2, loopB: 30.5 });
  expect(newDraft("Section")).toMatchObject({
    start: { value: 2 },
    end: { value: 30.5 },
  });
  // At the very end, the last formation is the section.
  set({ time: 48, index: 5, loopA: null, loopB: null });
  expect(newDraft("Section")).toMatchObject({
    start: { value: 40 },
    end: { value: 48 },
  });
  state([{ id: "a", name: "Section 1", start: 1, end: 2 }]);
  expect(newDraft("Section").name).toBe("Section 2");
});

test("the button counts the markers it opens", () => {
  const button = () => renderToStaticMarkup(createElement(MarkerControls));
  expect(button()).toContain('aria-label="Sections and bookmarks"');
  expect(button()).toContain('aria-haspopup="dialog"');
  state([{ id: "a", name: "Drop", start: 3 }]);
  expect(button()).toContain('aria-label="Sections and bookmarks, 1"');
});

test("only sections offer a loop", () => {
  expect(list()).toContain("Bookmarks mark one moment.");
  state(
    [
      { id: "a", name: "Intro", start: 0, end: 8 },
      { id: "b", name: "Drop", start: 12.3 },
    ],
    { loopA: 0, loopB: 8, rangeLoop: true },
  );
  const [intro, drop] = rows(list());
  expect(intro).toContain("00:00.0 – 00:08.0 · Looping");
  expect(intro).toContain('aria-label="Loop Intro"');
  expect(drop).toContain("00:12.3");
  expect(drop).not.toContain("Loop");
  expect(drop).toContain('aria-label="Edit Drop"');
  expect(list()).toContain("From A–B, 00:00.0 – 00:08.0");
});

test("markers past the end explain themselves and stay editable", () => {
  state([
    { id: "a", name: "Finale", start: 40, end: 52 },
    { id: "b", name: "Encore", start: 60, end: 70 },
  ]);
  const [finale, encore] = rows(list());
  expect(finale).toContain("Ends after the timeline.");
  expect(finale).toMatch(/class="markerJump"[^>]*aria-disabled="false"/);
  expect(finale).toMatch(/class="markerLoop"[^>]*aria-disabled="true"/);
  expect(encore).toContain("After the end of the timeline.");
  expect(encore).toMatch(/class="markerJump"[^>]*aria-disabled="true"/);
  expect(encore).toContain('aria-label="Edit Encore"');
});

test("the form fits the kind of marker", () => {
  const section = form(draft());
  expect(section).toContain('<label for="markerEnd">End</label>');
  expect(section).toContain("Lasts 10 s.");
  expect(section).toContain("Add section");
  expect(section).not.toContain("deleteMarker");
  expect(section).not.toContain('role="alert"');
  const bookmark = form(draft({ kind: "Bookmark" }));
  expect(bookmark).toContain('<label for="markerStart">Time</label>');
  expect(bookmark).not.toContain("markerEnd");
  state([{ id: "a", name: "Chorus", start: 10, end: 20 }]);
  const edited = form(draft({ id: "a" }));
  expect(edited).toContain("Save changes");
  expect(edited).toContain("deleteMarker");
});
