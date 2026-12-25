import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { sample } from "../src/model";
import { fitView, timeAt } from "../src/timeline";
import {
  Blocks,
  fineClock,
  nudged,
  pinchView,
  Playhead,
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
