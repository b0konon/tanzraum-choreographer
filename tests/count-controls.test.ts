import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import {
  CountControls,
  CountForm,
  CountList,
  findCountProblem,
  newCountDraft,
  retime,
  type CountDraft,
} from "../src/CountControls";
import {
  CountTapper,
  redoTaps,
  tapConflict,
  tapSummary,
  withTaps,
  type Tap,
} from "../src/CountTapper";
import { nextCount } from "../src/counts";
import { get, set, useEditor } from "../src/editor";
import { sample, type CountMarker } from "../src/model";

const at = (value: number) => ({ text: String(value), value });
const draft = (part: Partial<CountDraft> = {}): CountDraft => ({
  time: at(10),
  count: 1,
  picked: false,
  note: "",
  ...part,
});
const counts: CountMarker[] = [
  { id: "a", time: 10, count: 7 },
  { id: "b", time: 10.52, count: 8, note: "Jump" },
];
/** Server rendering reads the store's initial state. */
function state(counts?: CountMarker[], part = {}) {
  const next = { ...part, data: { ...sample(), counts } };
  Object.assign(useEditor.getInitialState(), next);
  set(next);
}
const nothing = () => {};
const list = () =>
  renderToStaticMarkup(
    createElement(CountList, {
      onEdit: nothing,
      onNew: nothing,
      onTap: nothing,
      onDelete: nothing,
      onDone: nothing,
    }),
  );
const form = (initial: CountDraft) =>
  renderToStaticMarkup(createElement(CountForm, { initial, onSaved: nothing }));
const tapper = (taps: Tap[], part = {}) =>
  renderToStaticMarkup(
    createElement(CountTapper, {
      taps,
      unlooped: false,
      warning: "",
      onTaps: nothing,
      onSaved: nothing,
      onDiscard: nothing,
      ...part,
    }),
  );
const checked = (html: string) =>
  [...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => tag.includes("checked"))
    .map((tag) => Number(tag.match(/value="(\d)"/)![1]));

beforeEach(() => state(undefined, { time: 0, index: 0, playing: false }));

test("problems name the field and the way out", () => {
  const problem = (part: Partial<CountDraft>, total = 48) =>
    findCountProblem(draft(part), counts, total);
  expect(problem({ time: at(11) })).toBeNull();
  expect(problem({ time: at(NaN) })?.field).toBe("time");
  expect(problem({ time: at(60) })?.text).toBe("The timeline ends at 00:48.0.");
  expect(problem({})).toEqual({
    field: "time",
    text: "There is already a count at 00:10.0. Choose another time.",
  });
  // A count doesn't get in its own way, only in that of others.
  expect(problem({ id: "a" })).toBeNull();
  expect(problem({ id: "b" })?.field).toBe("time");
  // Beyond a shortened routine, it keeps its time until that changes.
  expect(problem({ id: "a" }, 5)).toBeNull();
  const note = (length: number) =>
    problem({ time: at(11), note: ` ${"x".repeat(length)} ` });
  expect(note(120)).toBeNull();
  expect(note(121)?.field).toBe("note");
});

test("a new count starts at the playhead and follows the one before", () => {
  expect(newCountDraft()).toMatchObject({ count: 1, time: { value: 0 } });
  state(counts, { time: 10.3 });
  expect(newCountDraft()).toMatchObject({ count: 8, time: { value: 10.3 } });
  set({ time: 12.345 });
  expect(newCountDraft()).toMatchObject({
    count: 1,
    time: { text: "00:12.34", value: 12.345 },
  });
});

test("the suggestion follows an edited time until a count is chosen", () => {
  const data = { ...sample(), counts };
  expect(retime(draft(), at(10.2), data).count).toBe(8);
  expect(retime(draft({ count: 5 }), at(NaN), data).count).toBe(5);
  expect(retime(draft({ count: 5, picked: true }), at(10.2), data).count).toBe(5);
});

test("the button counts the counts it opens", () => {
  const button = () => renderToStaticMarkup(createElement(CountControls));
  expect(button()).toContain('aria-label="Counts"');
  expect(button()).toContain('aria-haspopup="dialog"');
  state(counts);
  expect(button()).toContain('aria-label="Counts, 2"');
});

test("the list names every action and marks where the song is", () => {
  expect(list()).toContain("Counts put the numbers 1 to 8 on the timeline");
  state(counts, { time: 10.6 });
  const html = list(),
    rows = html.match(/<li>.*?<\/li>/gs)!;
  expect(html).toContain("Add count 1");
  expect(rows).toHaveLength(2);
  expect(rows[0]).toContain('aria-label="Edit count 7, 00:10.00"');
  expect(rows[1]).toContain('aria-label="Delete count 8, 00:10.52"');
  expect(rows[1]).toContain("<em>Jump</em>");
  expect(rows[0]).not.toContain("aria-current");
  expect(rows[1]).toContain('aria-current="true"');
});

test("a count past the end explains itself and stays editable", () => {
  state([{ id: "z", time: 60, count: 1 }]);
  expect(list()).toMatch(/class="markerJump"[^>]*aria-disabled="true"/);
  expect(list()).toContain("After the end of the timeline.");
  expect(list()).toContain("edit-count-z");
});

test("the form offers exactly 1 to 8, with labelled fields", () => {
  state(counts);
  const html = form(draft({ count: 8, time: at(10.2) }));
  expect(html.match(/type="radio"/g)).toHaveLength(8);
  expect(checked(html)).toEqual([8]);
  expect(html).toContain("<legend>Count</legend>");
  expect(html).toContain('<label for="countTime">Time</label>');
  expect(html).toContain('<label for="countNote">Note (optional)</label>');
  expect(html).toMatch(/id="countNote"[^>]*maxLength="120"/i);
  expect(html).toContain("Suggested to follow the count before it.");
  expect(form(draft({ id: "a", picked: true }))).toContain("Save changes");
  expect(form(draft({ picked: true }))).not.toContain("Suggested");
});

test("taps are suggested in order, wrap after 8 and leave the routine alone", () => {
  const data = { ...sample(), counts };
  let taps: Tap[] = [];
  for (const time of [11, 11.5, 12])
    taps = [...taps, { time, count: nextCount(withTaps(data, taps), time) }];
  expect(taps.map(({ count }) => count)).toEqual([1, 2, 3]);
  expect(data.counts).toBe(counts);
  // Between saved counts, the nearest one before still decides.
  expect(nextCount(withTaps(data, taps), 10.3)).toBe(8);
  expect(withTaps(data, [])).toBe(data);
});

test("a tap on top of another count is a slip", () => {
  const data = { ...sample(), counts },
    taps = [{ time: 12, count: 1 }];
  expect(tapConflict(data, taps, 10)?.id).toBe("a");
  expect(tapConflict(data, taps, 12.03)?.time).toBe(12);
  expect(tapConflict(data, taps, 12.2)).toBeUndefined();
});

test("redoing a stretch only drops the taps in it", () => {
  const taps = [2, 6, 9, 10, 30].map((time) => ({ time, count: 1 }));
  expect(redoTaps(taps, 10).map(({ time }) => time)).toEqual([2, 30]);
});

test("unsaved taps are summed up and saved or discarded together", () => {
  expect(tapSummary([])).toBe("No taps yet.");
  expect(tapSummary([{ time: 4.1, count: 1 }])).toBe(
    "1 tap not saved yet, 00:04.1",
  );
  state(undefined, { time: 5 });
  const before = get(),
    empty = tapper([]);
  expect(empty).toContain('aria-label="Tap count 1"');
  expect(empty).toMatch(/id="saveTaps"[^>]*disabled=""/);
  expect(empty).toContain("Cancel");
  const html = tapper([
    { time: 4.1, count: 3 },
    { time: 4.6, count: 4 },
  ]);
  expect(html).toContain('aria-label="Tap count 5"');
  expect(checked(html)).toEqual([5]);
  expect(html).toContain("2 taps not saved yet, 00:04.1 – 00:04.6");
  expect(html).toContain("Save 2 counts");
  expect(html).toContain("Discard");
  expect(get()).toBe(before);
  expect(tapper([], { warning: "Save or discard" })).toContain('role="alert"');
  expect(tapper([], { unlooped: true })).toContain("Looping is off");
});
