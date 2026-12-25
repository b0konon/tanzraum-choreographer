import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { CueLayer, cueRows } from "../src/CueLayer";
import type { StepCue } from "../src/model";
import { fitView } from "../src/timeline";

const cue = (id: string, start: number, end: number): StepCue => ({
  id,
  text: id,
  start,
  end,
  target: "all",
});
const render = (cues?: StepCue[], view = fitView(100), width = 1000) =>
  renderToStaticMarkup(
    createElement(CueLayer, { cues, view, width, total: 100 }),
  );
const bars = (html: string) =>
  [...html.matchAll(/left:([-\d.e]+)%;width:([\d.]+)%/g)].map((m) => [
    Number(Number(m[1]).toFixed(6)),
    Number(Number(m[2]).toFixed(6)),
  ]);

test("a project without cues in reach gets no lane", () => {
  expect(render()).toBe("");
  expect(render([])).toBe("");
  // The routine became shorter than the cue's time.
  expect(render([cue("late", 140, 160)])).toBe("");
  // Out of view is different. The lane stays so the stage doesn't jump.
  const panned = render([cue("early", 0, 8)], { start: 50, span: 10 });
  expect(panned).toContain("cueLane");
  expect(bars(panned)).toEqual([]);
});

test("bars follow the view and take no pointers", () => {
  const cues = [cue("a", 20, 30)];
  const html = render(cues);
  expect(bars(html)).toEqual([[20, 10]]);
  expect(html).toContain('aria-hidden="true"');
  expect(html).not.toMatch(/<button|tabindex/);
  expect(bars(render(cues, { start: 15, span: 20 }))).toEqual([[25, 50]]);
});

test("simultaneous cues get a second row, and there is no third", () => {
  const ids = (cues: StepCue[]) =>
    cueRows(cues, 100).map((row) => row.map(({ id }) => id));
  expect(ids([cue("b", 10, 20), cue("a", 0, 10)])).toEqual([["a", "b"]]);
  expect(ids([0, 1, 2].map((i) => cue("c" + i, i, 50 + i)))).toEqual([
    ["c0", "c2"],
    ["c1"],
  ]);
});

test("very short cues still show, even at the very end", () => {
  const [[, short], [left, last]] = bars(
    render([cue("hit", 10, 10.1), cue("pose", 99.9, 100)]),
  );
  expect(short).toBeCloseTo(0.3);
  expect(last).toBeCloseTo(0.3);
  expect(left + last).toBeCloseTo(100);
});
