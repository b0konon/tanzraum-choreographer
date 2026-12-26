import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { fineClock } from "../src/editor";
import { sample } from "../src/model";
import {
  barStep,
  cueClock,
  gripPlaces,
  gripWidth,
  Handles,
} from "../src/BoundaryHandles";
import { arrange, Blocks } from "../src/FormationBlocks";
import { brief, fitView, openingView, timeAt } from "../src/timeline";
import {
  besideView,
  nudged,
  pinchView,
  Playhead,
  pullView,
  revealView,
  Ruler,
  snapWithin,
  TimingMenu,
  type Timeline,
  ZoomControls,
} from "../src/TimelineView";

const data = sample(),
  { forms } = data; // Six formations of 8 seconds.
const none = () => {};
const blocksOf = { data, forms, width: 960, height: 86 };

test("times keep their fraction without rounding up", () => {
  expect(fineClock(59.99)).toBe("00:59.9");
  expect(fineClock(2.3)).toBe("00:02.3");
  expect(fineClock(0.1 + 0.2)).toBe("00:00.3");
  expect(fineClock(61.25, 2)).toBe("01:01.25");
  expect(fineClock(12, 0)).toBe("00:12");
  // Only the first minutes lose a digit.
  expect(brief("00:12.3")).toBe("0:12.3");
  expect(brief("10:12")).toBe("10:12");
  expect(brief("60:00")).toBe("60:00");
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
    createElement(Blocks, { ...blocksOf, index: 1, view }),
  );
  // Only the visible part of three formations is drawn.
  expect(blocks.match(/left:[\d.]+%;width:[\d.]+%/g)).toEqual([
    "left:0%;width:25%",
    "left:25%;width:50%",
    "left:75%;width:25%",
  ]);
  expect(blocks).toContain('class="cutLeft"');
  expect(blocks).toContain('class="held"');
  expect(blocks).toContain('class="cutRight"');
  const ruler = renderToStaticMarkup(createElement(Ruler, { view, width: 640 }));
  expect(ruler).toContain('style="left:25%">0:08<');
  const playhead = (time: number) =>
    renderToStaticMarkup(
      createElement(Playhead, { time, view, total: 48, name: "Two Rows" }),
    );
  expect(playhead(8)).toContain('id="needle" style="left:25%"');
  expect(playhead(8.25)).toContain(
    'aria-valuetext="0:08.2 of 0:48, Two Rows"',
  );
  expect(playhead(30)).not.toContain("needle");
});

test("a close ruler labels fractions and a hidden one stays empty", () => {
  const ruler = (width: number) =>
    renderToStaticMarkup(
      createElement(Ruler, { view: { start: 12.3, span: 1 }, width }),
    );
  expect(ruler(400)).toContain(">0:12.4<");
  expect(ruler(400)).toContain(">0:13.0<");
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
        }),
      ).matchAll(/aria-disabled="(\w+)"/g),
    ].map((m) => m[1]);
  expect(disabled(48)).toEqual(["true", "false"]);
  expect(disabled(12)).toEqual(["false", "false"]);
  expect(disabled(1)).toEqual(["false", "true"]);
});

test("blocks lighten their travel, except where nobody travels", () => {
  const moves = (view: { start: number; span: number }, routine = forms) =>
    [
      ...renderToStaticMarkup(
        createElement(Blocks, {
          ...blocksOf,
          forms: routine,
          index: 0,
          view,
        }),
      ).matchAll(/class="travel(?: whole)?" style="left:([\d.]+)%/g),
    ].map((m) => Math.round(Number(m[1]) * 1000) / 1000);
  // Three of eight seconds. The last formation never leaves.
  expect(moves(fitView(48))).toEqual(Array(5).fill(62.5));
  // A block cut off by the view keeps its travel in place.
  expect(moves({ start: 6, span: 2 })).toEqual([0]);
  expect(moves({ start: 0, span: 4 })).toEqual([]);
  const still = forms.map((f) => ({ ...f, travel: 0 }));
  expect(moves(fitView(48), still)).toEqual([]);
});

test("the two handles never cover each other or leave the panel", () => {
  // Down to the narrowest phones, wherever the two lines are.
  for (const width of [220, 360, 960])
    for (let ends = 0; ends <= width; ends += 10)
      for (const apart of [0, 3, 15, 16, 30, 44, 60, 150]) {
        const travel = Math.max(0, ends - apart);
        const { end, travel: start } = gripPlaces(width, ends, travel);
        // Each keeps its full size, with its own bar on it.
        expect(end.left - start!.left).toBeGreaterThanOrEqual(gripWidth);
        for (const { bar, left } of [start!, end]) {
          expect(bar - left).toBeGreaterThanOrEqual(barStep / 2 - 1e-9);
          expect(left + gripWidth - bar).toBeGreaterThanOrEqual(
            barStep / 2 - 1e-9,
          );
        }
        expect(end.bar - start!.bar).toBeGreaterThanOrEqual(barStep);
        expect(end.left + gripWidth).toBeLessThanOrEqual(width + 38);
        expect(start!.left).toBeGreaterThanOrEqual(-38);
      }
});

test("handles sit on their own line where there is room", () => {
  expect(gripPlaces(360, 200, 100)).toEqual({
    travel: { bar: 100, left: 78 },
    end: { bar: 200, left: 178 },
  });
  // Closer than their size, they part halfway and reach outwards.
  expect(gripPlaces(360, 200, 180)).toEqual({
    travel: { bar: 180, left: 146 },
    end: { bar: 200, left: 190 },
  });
  // Without any travel, both bars make room.
  expect(gripPlaces(360, 200, 200)).toEqual({
    travel: { bar: 192, left: 156 },
    end: { bar: 208, left: 200 },
  });
  // A boundary out of view doesn't push the other handle away.
  expect(gripPlaces(360, 900, 350).travel!.bar).toBe(350);
  expect(gripPlaces(360, 200)).toEqual({ end: { bar: 200, left: 178 } });
});

test("a long song opens on its beginning, a short one as a whole", () => {
  expect(openingView(40, 8, 900)).toEqual(fitView(40));
  const long = openingView(180, 8, 900);
  expect(long.start).toBe(0);
  // A typical formation has room for its picture and name.
  expect((900 * 8) / long.span).toBeGreaterThanOrEqual(130);
  // Hiding just the last bit isn't worth it, and neither is a guess.
  expect(openingView(60, 8, 900)).toEqual(fitView(60));
  expect(openingView(180, 8, 0)).toEqual(fitView(180));
});

test("a narrow block loses its name first, then its picture", () => {
  const roomy = arrange(130, 80);
  expect(roomy.name).toBeGreaterThan(0);
  expect(roomy.picture).toBe(66);
  expect(roomy.arrow).toBe(true);
  const narrow = arrange(44, 44);
  expect(narrow.name).toBe(0);
  expect(narrow.picture).toBeGreaterThanOrEqual(20);
  expect(arrange(24, 24)).toMatchObject({ name: 0, picture: 0 });
  // Handles never stand on the picture or the name.
  for (const [width, hold] of [
    [130, 80],
    [130, 20],
    [90, 45],
    [60, 60],
  ]) {
    const { from, picture, name } = arrange(width, hold, true),
      stop = from < hold ? hold : width;
    expect(from + Math.max(picture, name)).toBeLessThanOrEqual(stop - 7);
  }
});

test("blocks are buttons with a name, and one of them is current", () => {
  const html = renderToStaticMarkup(
      createElement(Blocks, {
        ...blocksOf,
        index: 1,
        held: 0,
        view: { start: 0, span: 24 },
      }),
    ),
    buttons = html.match(/<button[^>]*>/g)!;
  // Those out of view are still there for a screen reader.
  expect(buttons).toHaveLength(6);
  expect(html.match(/class="away"/g)).toHaveLength(3);
  expect(buttons[1]).toContain('aria-label="2. Two Rows, 0:08"');
  expect(buttons.filter((b) => b.includes("aria-current"))).toEqual([
    buttons[1],
  ]);
  expect(buttons.filter((b) => b.includes('tabindex="0"'))).toEqual([
    buttons[1],
  ]);
  // The handles can be on another one.
  expect(buttons[0]).toContain('class="held"');
});

test("a chosen formation's end comes into view beside the playhead", () => {
  const view = { start: 10, span: 10 };
  expect(besideView(view, 60, 12, 15)).toBeNull();
  expect(besideView(view, 60, 8, 14)).toEqual({ start: 6, span: 10 });
  // Too far apart for both.
  expect(besideView(view, 60, 30, 15)).toEqual({ start: 25, span: 10 });
  expect(besideView(view, 60, 60, 15)).toEqual({ start: 50, span: 10 });
});

test("cues between tenths show their hundredths", () => {
  expect(cueClock(8)).toBe("0:08.0");
  expect(cueClock(0.1 + 0.2)).toBe("0:00.3");
  expect(cueClock(10.37)).toBe("0:10.37");
  expect(cueClock(59.999)).toBe("1:00.0");
  const snapped = [{ ...forms[0], duration: 10.375 }, ...forms.slice(1)];
  const html = renderToStaticMarkup(
    createElement(Handles, {
      forms: snapped,
      index: 0,
      view: fitView(50),
      width: 960,
      dragged: "end",
      snapped: true,
    }),
  );
  expect(html).toContain("<b>Ends 0:10.38</b><span>7.38 s hold");
  expect(html).toContain('aria-valuetext="0:10.38, 7.38 s hold');
});

test("handles name their boundary and hide outside the view", () => {
  const handles = (index: number, view = fitView(48), dragged?: "end") =>
    renderToStaticMarkup(
      createElement(Handles, { forms, index, view, width: 960, dragged }),
    );
  const first = handles(0);
  expect(first).toContain('aria-label="When travel to Two Rows starts"');
  expect(first).toContain('aria-label="When Opening V ends"');
  expect(first).toContain('aria-valuetext="0:05.0, 5 s hold, 3 s travel"');
  expect(first).not.toContain("edgeReadout");
  const last = handles(5);
  expect(last).not.toContain("travelStart");
  expect(last).toContain('aria-valuetext="0:48.0, 8 s hold"');
  const early = { start: 0, span: 6 };
  expect(handles(0, early).match(/edgeGrip away/g)).toHaveLength(1);
  // The one being dragged stays, with its times.
  expect(handles(0, early, "end")).not.toContain("edgeGrip away");
  expect(handles(0, early, "end")).toContain("<b>Ends 0:08.0</b>");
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

test("snapping reaches the same few pixels at every zoom", () => {
  const wide = snapWithin(fitView(48), 960, 20, false)!;
  expect(wide).toBeCloseTo(0.4);
  expect(snapWithin({ start: 18, span: 6 }, 960, 20, false)).toBeCloseTo(
    wide / 8,
  );
  // The edges of the view still count.
  expect(snapWithin(fitView(48), 960, 48, false)).toBeCloseTo(0.4);
  expect(snapWithin({ start: 21, span: 6 }, 960, 20, false)).toBeUndefined();
  // Sliding the view past the playhead doesn't stop there.
  expect(snapWithin(fitView(48), 960, 20, true)).toBeUndefined();
  expect(snapWithin(fitView(48), 0, 20, false)).toBeUndefined();
});

test("an end that keeps later cues shows both formations and stops at the next one", () => {
  const handles = (index: number, ripple: boolean, snapped = false) =>
    renderToStaticMarkup(
      createElement(Handles, {
        forms,
        index,
        view: fitView(48),
        width: 960,
        dragged: "end",
        ripple,
        snapped,
      }),
    );
  const ends = (html: string) => html.slice(html.indexOf('id="formationEnd"'));
  const fixed = ends(handles(0, false));
  expect(fixed).toContain('aria-valuemin="3" aria-valuemax="13"');
  expect(fixed).toContain(
    'aria-valuetext="0:08.0, 5 s hold, 3 s travel. Two Rows: 5 s hold, 3 s travel"',
  );
  expect(fixed).toContain("<span>Two Rows: 5 s hold, 3 s travel</span>");
  const shifting = ends(handles(0, true));
  expect(shifting).toContain('aria-valuemin="3" aria-valuemax="3600"');
  expect(shifting).not.toContain("Two Rows: ");
  // The last formation has no neighbor to trade with.
  expect(ends(handles(5, false))).toContain('aria-valuemax="3640"');
  expect(shifting).not.toContain("Snapped");
  const caught = handles(0, true, true);
  expect(caught).toContain("Snapped to playhead");
  expect(caught.match(/caught/g)).toHaveLength(1);
});

test("the timing menu shows both choices on its button", () => {
  const render = (ripple: boolean, snap: boolean) =>
    renderToStaticMarkup(
      createElement(TimingMenu, {
        timeline: {
          modes: { ripple, snap },
          view: fitView(48),
          total: 48,
          toggle: none,
          zoom: none,
        } as unknown as Timeline,
      }),
    );
  const tag = (html: string, id: string) =>
    html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))![0];
  const both = render(true, true);
  expect(tag(both, "timingOptions")).toContain(
    'aria-label="Timing options, Later formations move along, Snaps to playhead"',
  );
  expect(tag(both, "timingOptions")).not.toMatch(/class="[^"]*active/);
  const one = render(true, false);
  expect(tag(one, "timingOptions")).toContain("No snapping");
  expect(tag(one, "timingOptions")).toMatch(/class="[^"]*active/);
  expect(tag(one, "shiftLater")).toContain('role="switch" aria-checked="true"');
  expect(tag(one, "snapPlayhead")).toContain('aria-checked="false"');
  expect(one).toContain("Handles move freely past the playhead.");
  // The handles go to a neighbor from here. The first one has only one.
  expect(tag(one, "handlesBefore")).toContain("disabled");
  expect(tag(one, "handlesAfter")).toContain("Show handles for ");
  for (const id of ["zoomOut", "zoomIn"]) expect(tag(one, id)).toBeDefined();
});
