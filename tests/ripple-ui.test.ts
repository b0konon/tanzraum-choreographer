import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import { edit, get, historyStep, set } from "../src/editor";
import { sample, type Formation, type MoveTiming } from "../src/model";
import { planRipple } from "../src/ripple";
import {
  applyRipple,
  defaultDelay,
  delayRange,
  RippleForm,
  RipplePicker,
} from "../src/RippleTools";
import { setLocked } from "../src/selection";
import { setTiming } from "../src/timing";
import { setWing } from "../src/wings";

const everyone = [0, 1, 2, 3, 4, 5, 6, 7];
const render = (form: Formation, next?: Formation, ids = everyone) =>
  renderToStaticMarkup(
    createElement(RippleForm, {
      form,
      next,
      ids,
      dancers: sample().dancers,
      onClose: () => {},
    }),
  );
const names = (html: string) =>
  [...html.matchAll(/<th scope="row">(\w+)/g)].map((m) => m[1]);
const applies = (html: string) =>
  !html.match(/<button class="primary"[^>]*>/)![0].includes("disabled");

beforeEach(() => {
  globalThis.alert = () => {};
  set({ data: sample(), index: 0, past: [], future: [], time: 0 });
});

test("the default delay and the slider's limit work for any travel and group", () => {
  const { forms } = sample();
  for (const travel of [0.05, 0.3, 0.7, 1, 3, 8, 60])
    for (const count of [2, 3, 8, 30, 100]) {
      const points = Array.from({ length: count }, (_, i): [number, number] => [
        (i * 100) / count,
        50,
      ]);
      const form = { ...forms[0], points, travel },
        next = { ...forms[1], points: points.map(([x]): [number, number] => [x, 90]) };
      const check = (delay: number) =>
        planRipple(form, next, [...points.keys()], "left", delay);
      const { maxDelay } = check(0.1),
        { step, max } = delayRange(maxDelay),
        first = defaultDelay(maxDelay);
      expect(first).toBeGreaterThan(0);
      expect(step).toBeGreaterThan(0);
      expect(step).toBeLessThan(max);
      expect(first).toBeLessThanOrEqual(max);
      for (const delay of [step, first, max]) expect(check(delay).error).toBeNull();
      // Everyone keeps at least half the travel time by default.
      expect(travel - (count - 1) * first).toBeGreaterThanOrEqual(travel / 2 - 1e-9);
    }
  expect(defaultDelay(2.9)).toBe(0.5);
  expect(defaultDelay(2.9 / 7)).toBe(0.2);
  expect(delayRange(2.9 / 7)).toEqual({ step: 0.01, max: 0.41 });
});

test("the preview lists names and times in departure order", () => {
  const { forms } = sample();
  const html = render(forms[0], forms[1]);
  expect(names(html)).toEqual([
    "Mia", "Zoe", "Ava", "Ella", "Kai", "Noah", "Finn", "Leo",
  ]);
  expect(html).toContain("8 dancers move for 1.6 s each");
  expect(html).toMatch(/Zoe<\/th>.*?<td>0\.2 s<\/td><td>1\.8 s<\/td>/);
  expect(html).not.toContain("rippleSkipped");
  expect(applies(html)).toBe(true);
});

test("close departures are still told apart", () => {
  const { forms } = sample();
  const html = render({ ...forms[0], travel: 0.1 }, forms[1]);
  const leaves = [...html.matchAll(/<\/td><td>([\d.]+) s<\/td><td>/g)].map((m) => m[1]);
  expect(leaves).toHaveLength(8);
  expect(new Set(leaves).size).toBe(8);
});

test("dancers without a move are counted and left out of the preview", () => {
  const { forms } = sample();
  const [form, next] = forms;
  next.points[0] = [...form.points[0]];
  setWing(form, [1, 2], "left");
  setWing(next, [1], "right");
  setLocked(form, [3], true);
  const html = render(form, next, [0, 1, 2, 3, 4]);
  expect(names(html)).toEqual(["Zoe", "Ava", "Finn"]);
  expect(html).toContain("2 skipped");
});

test("Apply stays off without enough movers, travel time or a next formation", () => {
  const { forms } = sample();
  const [form, next] = forms;
  const still = structuredClone(next);
  still.points[0] = [...form.points[0]];
  for (const html of [
    render(form),
    render({ ...form, travel: 0 }, next),
    render(form, still, [0, 1]),
  ]) {
    expect(html).toContain("rippleError");
    expect(html).not.toContain("rippleDelay");
    expect(names(html)).toEqual([]);
    expect(applies(html)).toBe(false);
  }
  expect(render({ ...form, travel: 0 }, next)).toContain("Set travel time");
  expect(render(form)).not.toContain("Set travel time");
});

test("applying takes one undo step and leaves everything else alone", () => {
  const kept: MoveTiming = [0.25, 0.5];
  edit((d) => setTiming(d.forms[0], [0, 7], kept));
  const before = get();
  const [form, next] = before.data.forms;
  // Mia is selected but stays in place, so keeps an earlier timing.
  next.points[0] = [...form.points[0]];
  const plan = planRipple(form, next, [2, 0, 1], "selection", 1);
  edit((d, i) => applyRipple(d.forms[i], plan));
  const after = get();
  expect(after.past).toHaveLength(before.past.length + 1);
  expect(after.data.forms[0].timings).toEqual([
    kept, plan.timings[1], plan.timings[0], null, null, null, null, kept,
  ]);
  const { timings: _, ...rest } = after.data.forms[0];
  const { timings: __, ...old } = form;
  expect(rest).toEqual(old);
  expect(after.data.forms.slice(1)).toEqual(before.data.forms.slice(1));
  historyStep();
  expect(get().data).toEqual(before.data);
});

test("the toolbar button opens an empty dialog", () => {
  const { forms } = sample();
  const html = renderToStaticMarkup(
    createElement(RipplePicker, { form: forms[0], ids: [0, 1], disabled: false }),
  );
  expect(html).toContain('id="ripple"');
  expect(html).not.toContain("<form");
});
