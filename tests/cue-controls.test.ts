import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import {
  countGroups,
  CountPicker,
  CueControls,
  CueForm,
  CueList,
  findCueProblem,
  newCueDraft,
  readTarget,
  sameDraft,
  targetValue,
  type CueDraft,
} from "../src/CueControls";
import { set, useEditor } from "../src/editor";
import { sample, type CountMarker, type StepCue } from "../src/model";

const groups = [{ id: "g1", name: "Front row", members: [0, 1] }];
const at = (value: number) => ({ text: String(value), value });
const draft = (part: Partial<CueDraft> = {}): CueDraft => ({
  text: "Arms up",
  target: "all",
  start: at(10),
  end: at(12),
  ...part,
});
const cue = (part: Partial<StepCue> = {}): StepCue => ({
  id: "a",
  text: "Arms up",
  start: 10,
  end: 12,
  target: "all",
  ...part,
});
/** Server rendering reads the store's initial state. */
function state(cues?: StepCue[], part = {}) {
  const next = { ...part, data: { ...sample(), groups, cues } };
  Object.assign(useEditor.getInitialState(), next);
  set(next);
}
const nothing = () => {};
const list = () =>
  renderToStaticMarkup(
    createElement(CueList, {
      onEdit: nothing,
      onNew: nothing,
      onDelete: nothing,
      onDone: nothing,
    }),
  );
const form = (draft: CueDraft) =>
  renderToStaticMarkup(
    createElement(CueForm, { draft, onChange: nothing, onSaved: nothing }),
  );

beforeEach(() => state(undefined, { time: 0, index: 0 }));

test("each kind of target survives the trip through its option", () => {
  const data = { ...sample(), groups };
  for (const target of ["all", { dancer: 2 }, { group: "g1" }] as const)
    expect(readTarget(targetValue(target), data)).toEqual(target);
  for (const gone of ["", "group:g2", "dancer:99", "dancer:-1", "dancer:"])
    expect(readTarget(gone, data)).toBeNull();
});

test("problems name the field and the way out", () => {
  const data = { ...sample(), groups };
  const problem = (part: Partial<CueDraft>, previous?: StepCue) =>
    findCueProblem(draft(part), data, 48, previous);
  expect(problem({})).toBeNull();
  expect(problem({ text: " \n " })?.field).toBe("text");
  expect(problem({ text: ` ${"x".repeat(300)} ` })).toBeNull();
  expect(problem({ text: "x".repeat(301) })?.text).toContain("300");
  expect(problem({ target: "group:gone" })?.field).toBe("target");
  expect(problem({ start: at(NaN) })?.field).toBe("start");
  expect(problem({ end: at(60) })?.text).toBe("The timeline ends at 00:48.0.");
  expect(problem({ end: at(10.05) })).toEqual({
    field: "end",
    text: "The end has to be at least 0.1 s after the start at 00:10.0.",
  });
  expect(problem({ start: at(0.7), end: at(0.8) })).toBeNull();
  // Beyond a shortened routine, a cue keeps its times until they change.
  const late = { start: at(60), end: at(62) };
  expect(problem(late, cue({ start: 60, end: 62 }))).toBeNull();
  expect(problem(late, cue({ start: 60, end: 63 }))?.field).toBe("end");
});

test("a draft counts as changed once saving it would make a difference", () => {
  const initial = draft();
  expect(sameDraft(initial, draft())).toBe(true);
  expect(sameDraft(initial, draft({ text: "Arms up " }))).toBe(true);
  expect(
    sameDraft(initial, draft({ start: { text: "0:10", value: 10 } })),
  ).toBe(true);
  for (const part of [
    { text: "Arms down" },
    { text: "" },
    { target: "dancer:0" },
    { start: at(10.5) },
    { end: at(NaN) },
  ])
    expect(sameDraft(initial, draft(part))).toBe(false);
});

test("a new cue starts at the playhead and stays within the song", () => {
  set({ time: 12.345, index: 1 });
  expect(newCueDraft()).toMatchObject({
    text: "",
    target: "all",
    start: { text: "00:12.34", value: 12.345 },
    end: { value: 14.345 },
  });
  set({ time: 47, index: 5 });
  expect(newCueDraft()).toMatchObject({
    start: { value: 47 },
    end: { value: 48 },
  });
  set({ time: 48, index: 5 });
  expect(newCueDraft()).toMatchObject({
    start: { value: 46 },
    end: { value: 48 },
  });
});

test("the button counts the cues it opens", () => {
  const button = () => renderToStaticMarkup(createElement(CueControls));
  expect(button()).toContain('aria-label="Step cues"');
  expect(button()).toContain('aria-haspopup="dialog"');
  state([cue()]);
  expect(button()).toContain('aria-label="Step cues, 1"');
});

test("the list tells when and for whom, and names every action", () => {
  expect(list()).toContain("Cues are short instructions");
  const dancer = sample().dancers[2].name;
  state([
    cue(),
    cue({ id: "b", start: 20, end: 21.5, target: { group: "g1" } }),
    cue({ id: "c", start: 30, end: 31, target: { dancer: 2 } }),
  ]);
  const html = list(),
    rows = html.match(/<li>.*?<\/li>/gs)!;
  expect(rows).toHaveLength(3);
  expect(rows[0]).toContain("00:10.0 – 00:12.0 · Everyone");
  expect(rows[1]).toContain("00:20.0 – 00:21.5 · Front row");
  expect(rows[2]).toContain(`· ${dancer}`);
  // The time tells apart cues that say the same.
  expect(rows[0]).toContain('aria-label="Edit Arms up, 00:10.0"');
  expect(rows[1]).toContain('aria-label="Delete Arms up, 00:20.0"');
});

test("cues past the end explain themselves and stay editable", () => {
  state([
    cue({ id: "a", start: 47, end: 50 }),
    cue({ id: "b", start: 60, end: 62 }),
  ]);
  const [cut, lost] = list().match(/<li>.*?<\/li>/gs)!;
  expect(cut).toContain("Ends after the timeline.");
  expect(cut).toContain('aria-disabled="false"');
  expect(lost).toContain("After the end of the timeline.");
  expect(lost).toMatch(/class="markerJump"[^>]*aria-disabled="true"/);
  expect(lost).toContain("edit-cue-b");
});

test("the form labels its fields and offers everyone, groups and dancers", () => {
  const html = form(draft({ target: "group:g1" }));
  for (const [id, label] of [
    ["cueText", "Instruction"],
    ["cueTarget", "For"],
    ["cueStart", "Start"],
    ["cueEnd", "End"],
  ]) {
    expect(html).toContain(`<label for="${id}">${label}</label>`);
    expect(html).toContain(`id="${id}"`);
  }
  expect(html).toContain('<option value="all">Everyone</option>');
  expect(html).toContain('<option value="group:g1" selected="">Front row');
  expect(html.match(/value="dancer:/g)).toHaveLength(sample().dancers.length);
  expect(html).toContain("Shows for 2 s.");
  expect(html).toContain("Add cue");
  expect(html).not.toContain('role="alert"');
  expect(form(draft({ id: "a" }))).toContain("Save changes");
  state(undefined);
  set({ data: { ...sample() } });
  Object.assign(useEditor.getInitialState(), { data: sample() });
  expect(form(draft())).not.toContain('label="Groups"');
});

const counts: CountMarker[] = [
  { id: "one", time: 0.5, count: 1 },
  { id: "five", time: 8, count: 5, note: "Clap" },
  { id: "eight", time: 12.345, count: 8 },
  { id: "late", time: 90, count: 1 },
];
const counted = (list: CountMarker[] | undefined = counts) => {
  const data = { ...sample(), groups, counts: list };
  Object.assign(useEditor.getInitialState(), { data });
  set({ data });
  return data;
};

test("counts are listed by formation, without those past the end", () => {
  const data = counted(),
    ids = (total: number) =>
      countGroups(data, total).map(({ name, counts }) => [
        name,
        counts.map(({ id }) => id).join(),
      ]);
  // The second formation starts exactly at eight seconds.
  expect(ids(48)).toEqual([
    [data.forms[0].name, "one"],
    [data.forms[1].name, "five,eight"],
  ]);
  // Music may run on after the last formation.
  expect(ids(100).at(-1)).toEqual([data.forms.at(-1)!.name, "late"]);
});

test("the cue form offers marked counts for both times", () => {
  counted([]);
  expect(form(draft())).not.toContain("cueCount");
  expect(form(draft())).not.toContain("Choosing a count");
  counted();
  const html = form(draft({ start: at(8), end: at(12.34) }));
  expect(html).toContain('aria-label="Set Start to a marked count"');
  expect(html).toContain('aria-label="Set End to a marked count"');
  expect(html).toContain("Choosing a count copies its time.");
  // Only an exact match counts as being on that count.
  expect(html.match(/<option value="five" selected="">/g)).toHaveLength(1);
  expect(html).not.toContain('<option value="eight" selected');
  expect(html).toContain(">5 · 00:08.0 · Clap<");
  expect(html).not.toContain('value="late"');
});

test("choosing a count copies its exact time", () => {
  counted();
  const chosen: unknown[] = [];
  let select: any;
  function Probe() {
    select = CountPicker({
      id: "x",
      label: "End",
      value: 10,
      onChange: (value) => chosen.push(value),
    });
    return select;
  }
  renderToStaticMarkup(createElement(Probe));
  expect(select.props.value).toBe("");
  select.props.onChange({ target: { value: "eight" } });
  select.props.onChange({ target: { value: "gone" } });
  expect(chosen).toEqual([{ text: "00:12.34", value: 12.345 }]);
});
