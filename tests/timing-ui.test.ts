import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { defaultStage } from "../src/formations";
import { sample, type Formation, type MoveTiming } from "../src/model";
import { PathBar } from "../src/PathTools";
import { setTiming } from "../src/timing";
import { adjustTiming, seconds } from "../src/timingEditing";
import { TimingBar } from "../src/TimingTools";

const { forms, dancers } = sample();
const none = () => {};

test("start and finish snap to tenths and cannot cross", () => {
  const start = adjustTiming(null, 0, 1.04, 4)!;
  expect(start).toEqual([0.25, 1]);
  expect(adjustTiming(start, 1, 3.02, 4)).toEqual([0.25, 0.75]);
  expect(adjustTiming([0.25, 0.75], 0, 9, 4)![0]).toBeCloseTo(0.725);
  expect(adjustTiming([0.25, 0.75], 1, -9, 4)![1]).toBeCloseTo(0.275);
});

test("covering the whole travel time stores no timing", () => {
  expect(adjustTiming([0.25, 1], 0, -2, 4)).toBeNull();
  expect(adjustTiming([0, 0.5], 1, 99, 4)).toBeNull();
  // Travel times between steps still end in a stop.
  expect(adjustTiming([0, 0.5], 1, 3.24, 3.25)).toBeNull();
  expect(adjustTiming([0, 0.5], 1, 0.7, 0.7)).toBeNull();
});

test("short moves use finer steps and loaded timings stay valid", () => {
  expect(adjustTiming(null, 0, 0.1, 0.5)).toEqual([0.2, 1]);
  const tiny: MoveTiming = [0.999, 1];
  for (const edge of [0, 1] as const)
    for (const target of [0, 1.5, 3]) {
      const [a, b] = adjustTiming(tiny, edge, target, 3) ?? [0, 1];
      expect(a >= 0 && a < b && b <= 1).toBe(true);
    }
});

const bar = (timing: MoveTiming | null, travel: number, disabled = false) =>
  renderToStaticMarkup(
    createElement(TimingBar, {
      name: "Mia",
      color: "#fff",
      travel,
      timing,
      progress: 0.5,
      disabled,
      resettable: !!timing,
      onReset: none,
    }),
  );

test("the timing bar shows seconds that scale with the travel time", () => {
  const html = bar([0.25, 0.75], 4);
  expect(html).toContain("Leaves<b>1 s</b>");
  expect(html).toContain("Arrives<b>3 s</b>");
  expect(html).toContain('aria-valuetext="1 s into 4 s of travel"');
  expect(bar([0.25, 0.75], 6)).toContain("Leaves<b>1.5 s</b>");
  expect(seconds(2 / 3)).toBe("0.67 s");
});

test("reset needs a timing and a dancer without a move has no handles", () => {
  const reset = (html: string) => html.match(/<button[^>]*fullTravel[^>]*>/)![0];
  expect(reset(bar(null, 4))).toContain("disabled");
  expect(reset(bar([0, 0.5], 4))).not.toContain("disabled");
  const off = bar(null, 0, true);
  expect(off.match(/role="slider"[^>]*disabled/g)).toHaveLength(2);
  expect(off).not.toContain("NaN");
  expect(off).not.toContain("timingNow");
});

test("the path bar measures speed over the dancer's own time", () => {
  const status = (form: Formation) =>
    renderToStaticMarkup(
      createElement(PathBar, {
        form,
        next: forms[1],
        controls: form.controls,
        timings: form.timings,
        points: form.points,
        dancers,
        stage: defaultStage,
        who: 0,
        onPick: none,
        onReset: none,
        onHide: none,
        onDone: none,
      }),
    );
  const speed = (html: string) => Number(html.match(/([\d.]+) m\/s/)![1]);
  const timed = structuredClone(forms[0]);
  setTiming(timed, [0], [0.5, 0.75]);
  expect(speed(status(timed))).toBeCloseTo(4 * speed(status(forms[0])), 1);
  expect(status(timed)).toContain("in 0.75 s");
  expect(status(timed)).toContain("Mia (timed)");
  expect(status(forms[0])).toContain("in 3 s");
});
