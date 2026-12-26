import "fake-indexeddb/auto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, expect, test } from "vitest";
import { get, init, set, useEditor } from "../src/editor";
import { copyRange, pasteRange } from "../src/formationRanges";
import { mirrorRange } from "../src/mirrorRange";
import { sample, type Formation } from "../src/model";
import {
  cutImpact,
  pasteImpact,
  pick,
  rangeSeconds,
  type Picked,
} from "../src/rangeImpact";
import { RangeButton, RangePanel } from "../src/RangeTools";

/** Server rendering reads the store's initial state. */
function state(part = {}) {
  const next = { data: sample(), index: 0, rangeClipboard: null, ...part };
  Object.assign(useEditor.getInitialState(), next);
  set(next);
}
const range = (first: number, last: number): Picked => ({
  first,
  last,
  anchor: null,
});
const panel = (initial?: Parameters<typeof RangePanel>[0]["initial"]) =>
  renderToStaticMarkup(createElement(RangePanel, { initial, onClose: () => {} }));
const button = () =>
  renderToStaticMarkup(
    createElement(RangeButton, { id: "range", onOpen: () => {} }),
  );
const chosen = (html: string) =>
  [...html.matchAll(/data-range="(\d+)" aria-pressed="true"/g)].map((m) =>
    Number(m[1]),
  );
const tag = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0];
const starts = (forms: Formation[]) =>
  forms.map((_, i) => rangeSeconds(forms, { first: 0, last: i - 1 }));

// Gives autosave somewhere to write.
beforeAll(init);
beforeEach(() => state());

test("two taps mark a range in either direction, a third starts over", () => {
  const first = pick(range(0, 0), 4);
  expect(first).toEqual({ first: 4, last: 4, anchor: 4 });
  expect(pick(first, 2)).toEqual(range(2, 4));
  expect(pick(first, 4)).toEqual(range(4, 4));
  expect(pick(range(2, 4), 1)).toEqual({ first: 1, last: 1, anchor: 1 });
  // Shift extends from the first formation.
  expect(pick(range(1, 1), 3, true)).toEqual(range(1, 3));
});

test("the predicted times match what pasting and cutting do", () => {
  const data = sample();
  data.forms.forEach((form, i) => (form.duration = 5 + i * 1.5));
  for (const mode of ["before", "after", "replace"] as const) {
    state({ data: structuredClone(data) });
    copyRange(0, 2);
    const impact = pasteImpact(data.forms, range(2, 3), mode, get().rangeClipboard!);
    expect(pasteRange(2, 3, mode)).toBeNull();
    const { forms } = get().data,
      later = forms.findIndex(
        (f, i) => i >= (mode === "before" ? 5 : 3) && f.name === impact.later!.name,
      );
    expect(starts(forms)[later]).toBeCloseTo(impact.later!.to);
    expect(starts(data.forms)[impact.later!.index]).toBeCloseTo(impact.later!.from);
    expect(
      rangeSeconds(forms, { first: 0, last: forms.length - 1 }),
    ).toBeCloseTo(impact.length.to);
  }
  state({ data: structuredClone(data) });
  const cut = cutImpact(data.forms, range(1, 2));
  copyRange(1, 2, true);
  expect(cut.shift).toBeCloseTo(-14.5);
  expect(starts(get().data.forms)[1]).toBeCloseTo(cut.later!.to);
});

test("only moves that lead somewhere new are named as reset", () => {
  const { forms } = sample();
  const curve = () => Array.from({ length: 8 }, () => [50, 20] as [number, number]);
  forms[0].controls = curve();
  forms[1].controls = curve();
  forms[2].timings = Array.from({ length: 8 }, () => [0, 0.5] as [number, number]);
  forms[4].controls = Array(8).fill(null);
  const block = forms.slice(1, 3);
  // Two Rows leads to Circle inside the range, so it keeps its curve.
  expect(pasteImpact(forms, range(0, 0), "after", block).reset).toEqual([
    "Opening V",
    "Circle",
  ]);
  expect(pasteImpact(forms, range(4, 4), "after", block).reset).toEqual(["Circle"]);
  expect(cutImpact(forms, range(1, 3)).reset).toEqual(["Opening V"]);
  expect(cutImpact(forms, range(0, 0)).reset).toEqual([]);
});

test("joins without travel time warn, unless nobody moves", () => {
  const { forms } = sample();
  expect(pasteImpact(forms, range(5, 5), "after", forms.slice(0, 2)).jumps).toEqual([
    "Final Pose",
  ]);
  expect(pasteImpact(forms, range(5, 5), "after", [forms[5]]).jumps).toEqual([]);
  expect(pasteImpact(forms, range(0, 0), "after", forms.slice(1, 3)).jumps).toEqual([]);
});

test("copying starts from the current formation with names, numbers and times", () => {
  state({ index: 1 });
  const html = panel();
  expect(chosen(html)).toEqual([1]);
  expect(html).toContain("<b>1 formation</b>, 8 s.");
  expect(html).toContain('<option value="2">3 · Circle</option>');
  expect(html).toContain("00:16.0 · 8 s");
  expect(tag(html, "rangePasteTab")).toContain("disabled");
  const several = panel({ source: range(1, 3) });
  expect(chosen(several)).toEqual([1, 2, 3]);
  expect(several).toContain("<b>3 formations</b>, 24 s.");
  expect(several).toContain("24 s earlier");
});

test("cutting everything is blocked with a reason, copying isn't", () => {
  const html = panel({ source: range(0, 5) });
  expect(tag(html, "rangeCut")).toContain("disabled");
  expect(tag(html, "rangeCopy")).not.toContain("disabled");
  expect(html).toContain("A routine needs at least one formation.");
});

test("pasting previews the spot, the shift and a deliberate replacement", () => {
  state({ rangeClipboard: sample().forms.slice(1, 3), index: 3 });
  const after = panel();
  expect(after).toContain("2 formations ready to paste");
  expect(chosen(after)).toEqual([3]);
  expect(after).toContain('class="insert-after"');
  expect(after).toContain("16 s later");
  expect(after).toContain("Diamond: 00:32.0 → 00:48.0");
  expect(after).toContain('aria-label="Paste 2 formations"');
  const replace = panel({ mode: "replace", target: range(3, 4) });
  expect(chosen(replace)).toEqual([3, 4]);
  expect(replace.match(/class="replacing"/g)).toHaveLength(2);
  expect(replace).toContain("Later formations keep their times.");
  // The dots announce the question that follows.
  expect(replace).toContain('aria-label="Replace 2 formations…"');
  expect(panel({ target: range(5, 5) })).toContain("No later formations to move.");
});

test("the button says what is copied until the roster changes", () => {
  expect(button()).toContain('aria-label="Copy and paste formations"');
  state({ rangeClipboard: mirrorRange(sample().forms.slice(0, 3)) });
  expect(button()).toContain("3 formations copied");
  expect(button()).toContain("<small>3</small>");
  state();
  expect(tag(panel({ tab: "paste" }), "rangeCopy")).toBeDefined();
});
