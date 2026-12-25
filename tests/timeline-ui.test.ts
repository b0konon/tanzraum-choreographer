import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { fineClock } from "../src/editor";
import { sample } from "../src/model";
import { gripPlaces, gripWidth, Handles } from "../src/BoundaryHandles";
import { fitView, timeAt } from "../src/timeline";
import {
  Blocks,
  nudged,
  pinchView,
  Playhead,
  pullView,
  revealView,
  Ruler,
  ZoomControls,
} from "../src/TimelineView";

const { forms } = sample(); // Six formations of 8 seconds.
const none = () => {};

test("times keep their fraction without rounding up", () => {
  expect(fineClock(59.99)).toBe("00:59.9");
  expect(fineClock(2.3)).toBe("00:02.3");
  expect(fineClock(0.1 + 0.2)).toBe("00:00.3");
  expect(fineClock(61.25, 2)).toBe("01:01.25");
  expect(fineClock(12, 0)).toBe("00:12");
});

test("a pinch keeps its time under the moving fingers", () => {
  const view = { start: 20, span: 20 };
  const next = pinchView(view, 100, 2, 0.4, 0.6);
  expect(next.span).toBe(10);
  expect(timeAt(next, 0.6)).toBeCloseTo(timeAt(view, 0.4));
  // Equal distance means the fingers only pan.
  expect(pinchView(view, 100, 1, 0.5, 0.25)).toEqual({ start: 25, span: 20 });
  expect(pinchView(view, 100, 0.01, 0.4, 0.6)).toEqual(fitView(100));
});

test("the view moves only when the playhead leaves it", () => {
  const view = { start: 10, span: 10 };
  expect(revealView(view, 60, 15, true)).toBeNull();
  expect(revealView(view, 60, 20, false)).toBeNull();
  // Playback turns the page a little early. Jumps center the cue.
  expect(revealView(view, 60, 19.5, true)).toEqual({ start: 18.5, span: 10 });
  expect(revealView(view, 60, 40, false)).toEqual({ start: 35, span: 10 });
  expect(revealView(view, 60, 0, false)).toEqual({ start: 0, span: 10 });
  expect(revealView(fitView(60), 60, 60, true)).toEqual(fitView(60));
});

test("arrow keys land on tenths of a second", () => {
  expect(nudged(1.234, "ArrowRight", false)).toBe(1.3);
  expect(nudged(0.3, "ArrowLeft", false)).toBe(0.2);
  expect(nudged(4, "ArrowLeft", true)).toBe(3);
  expect(nudged(4, "Home", false)).toBe(0);
  expect(nudged(4, "End", false)).toBe(Infinity);
  expect(nudged(4, "Enter", false)).toBeUndefined();
});

test("formations, ruler and playhead share one time scale", () => {
  const view = { start: 4, span: 16 };
  const blocks = renderToStaticMarkup(
    createElement(Blocks, { forms, index: 1, view }),
  );
  // Only the visible part of three formations is drawn.
  expect(blocks.match(/left:[\d.]+%;width:[\d.]+%/g)).toEqual([
    "left:0%;width:25%",
    "left:25%;width:50%",
    "left:75%;width:25%",
  ]);
  expect(blocks).toContain('class="cutLeft"');
  expect(blocks).toContain('class="current"');
  expect(blocks).toContain('class="cutRight"');
  const ruler = renderToStaticMarkup(createElement(Ruler, { view, width: 640 }));
  expect(ruler).toContain('style="left:25%">00:08<');
  const playhead = (time: number) =>
    renderToStaticMarkup(
      createElement(Playhead, { time, view, total: 48, name: "Two Rows" }),
    );
  expect(playhead(8)).toContain('id="needle" style="left:25%"');
  expect(playhead(8.25)).toContain(
    'aria-valuetext="00:08.2 of 00:48, Two Rows"',
  );
  expect(playhead(30)).not.toContain("needle");
});

test("a close ruler labels fractions and a hidden one stays empty", () => {
  const ruler = (width: number) =>
    renderToStaticMarkup(
      createElement(Ruler, { view: { start: 12.3, span: 1 }, width }),
    );
  expect(ruler(400)).toContain(">00:12.4<");
  expect(ruler(400)).toContain(">00:13.0<");
  expect(ruler(0)).not.toContain("<span");
});

test("zoom buttons mark their limits without losing focus", () => {
  const disabled = (span: number) =>
    [
      ...renderToStaticMarkup(
        createElement(ZoomControls, {
          view: { start: 0, span },
          total: 48,
          zoom: none,
          fit: none,
        }),
      ).matchAll(/aria-disabled="(\w+)"/g),
    ].map((m) => m[1]);
  expect(disabled(48)).toEqual(["true", "true", "false"]);
  expect(disabled(12)).toEqual(["false", "false", "false"]);
  expect(disabled(1)).toEqual(["false", "false", "true"]);
});

test("blocks hatch their travel, except where nobody travels", () => {
  const hatches = (view: { start: number; span: number }, routine = forms) =>
    [
      ...renderToStaticMarkup(
        createElement(Blocks, { forms: routine, index: 0, view }),
      ).matchAll(/class="travel" style="left:([\d.]+)%/g),
    ].map((m) => Math.round(Number(m[1]) * 1000) / 1000);
  // Three of eight seconds. The last formation never leaves.
  expect(hatches(fitView(48))).toEqual(Array(5).fill(62.5));
  // A block cut off by the view keeps its travel in place.
  expect(hatches({ start: 6, span: 2 })).toEqual([0]);
  expect(hatches({ start: 0, span: 4 })).toEqual([]);
  const still = forms.map((f) => ({ ...f, travel: 0 }));
  expect(hatches(fitView(48), still)).toEqual([]);
});

test("the two handles never overlap or leave the timeline", () => {
  const width = 360;
  for (const ends of [0, 5, 60, 180, 355, 360])
    for (const travel of [0, 5, 60, 180, 355, 360].filter((x) => x <= ends)) {
      const at = gripPlaces(width, ends, travel);
      expect(at.travel).toBeGreaterThanOrEqual(0);
      expect(at.end - at.travel!).toBeGreaterThanOrEqual(gripWidth);
      expect(at.end).toBeLessThanOrEqual(width - gripWidth);
    }
  // With room, both sit against their own line.
  expect(gripPlaces(width, 200, 200)).toEqual({ travel: 144, end: 200 });
  // A boundary out of view doesn't push the other handle away.
  expect(gripPlaces(width, 900, 350).travel).toBe(294);
  expect(gripPlaces(width, 360)).toEqual({ end: 304 });
});

test("handles name their boundary and hide outside the view", () => {
  const handles = (index: number, view = fitView(48), dragged?: "end") =>
    renderToStaticMarkup(
      createElement(Handles, { forms, index, view, width: 960, dragged }),
    );
  const first = handles(0);
  expect(first).toContain('aria-label="When travel to Two Rows starts"');
  expect(first).toContain('aria-label="When Opening V ends"');
  expect(first).toContain('aria-valuetext="00:05.0, 5 s hold, 3 s travel"');
  expect(first).not.toContain("edgeReadout");
  const last = handles(5);
  expect(last).not.toContain("travelStart");
  expect(last).toContain('aria-valuetext="00:48.0, 8 s hold"');
  const early = { start: 0, span: 6 };
  expect(handles(0, early).match(/edgeGrip away/g)).toHaveLength(1);
  // The one being dragged stays, with its times.
  expect(handles(0, early, "end")).not.toContain("edgeGrip away");
  expect(handles(0, early, "end")).toContain("<b>Ends 00:08.0</b>");
});

test("holding a boundary past the edge slides a zoomed view and widens a fitted one", () => {
  const view = { start: 10, span: 20 };
  const slid = pullView(view, false, 0.05, 0.1);
  expect(slid.span).toBe(20);
  expect(slid.start).toBeGreaterThan(10);
  expect(pullView(view, false, -0.05, 0.1).start).toBeLessThan(10);
  expect(pullView({ start: 0, span: 20 }, false, -1, 1).start).toBe(0);
  const wide = pullView(fitView(48), true, 0.05, 0.1);
  expect(wide.start).toBe(0);
  expect(wide.span).toBeGreaterThan(48);
  expect(pullView(fitView(48), true, -0.05, 0.1)).toEqual(fitView(48));
});
