import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import { edit, get, historyStep, set } from "../src/editor";
import { defaultStage } from "../src/formations";
import { sample } from "../src/model";
import { CycleBar, StretchControls, TransformBar } from "../src/SelectionTools";
import {
  cycle,
  identity,
  movable,
  setLocked,
  transformGroup,
  type Transform,
} from "../src/selection";
import { setWing } from "../src/wings";

const none = () => {};
const transformBar = (transform: Transform, outside = false) =>
  renderToStaticMarkup(
    createElement(TransformBar, {
      transform,
      outside,
      onChange: none,
      onCancel: none,
      onApply: none,
    }),
  );
const cycleBar = (steps: number, names = ["Mia", "Zoe", "Ava"]) =>
  renderToStaticMarkup(
    createElement(CycleBar, {
      names,
      steps,
      onTurn: none,
      onCancel: none,
      onApply: none,
    }),
  );
const applies = (html: string) =>
  !html.match(/<button[^>]*class="primary"[^>]*>/)![0].includes("disabled");

beforeEach(() => {
  globalThis.alert = none;
  set({ data: sample(), index: 0, past: [], future: [], time: 0 });
});

test("rotate and mirror stay the first transform tools", () => {
  const html = transformBar({ ...identity, angle: 30, flipX: true });
  expect(html).toContain("Rotation in degrees");
  expect(html).toContain("30°");
  expect(html).toMatch(/aria-label="Mirror left to right"[^>]*aria-pressed="true"/);
  expect(applies(html)).toBe(true);
});

test("a preview outside the stage can't be applied and suggests what to change", () => {
  const wide = transformBar({ ...identity, scaleX: 2 }, true);
  expect(applies(wide)).toBe(false);
  expect(wide).toContain("Try a smaller size");
  // The stage already warns about angles.
  const turned = transformBar({ ...identity, angle: 45 }, true);
  expect(applies(turned)).toBe(false);
  expect(turned).not.toContain("alert");
});

test("the size reads as one value until width and depth differ", () => {
  const output = (scaleX: number, scaleY: number) =>
    renderToStaticMarkup(
      createElement(StretchControls, {
        transform: { ...identity, scaleX, scaleY },
        onChange: none,
      }),
    ).match(/<output>(.*?)<\/output>/)![1];
  expect(output(1.1, 1.1)).toBe("110%");
  expect(output(0.55, 1.15)).toBe("55 × 115%");
});

test("the cycle bar names the order and says how far everyone moved", () => {
  const start = cycleBar(0);
  expect(start).toContain("Mia → Zoe → Ava → Mia");
  expect(start).toContain("Cycle 3 dancers");
  expect(applies(start)).toBe(false);
  expect(cycleBar(1)).toContain("1 spot forward");
  expect(cycleBar(-2)).toContain("2 spots back");
  expect(applies(cycleBar(-2))).toBe(true);
});

test("applying moves only free dancers and undoes in one step", () => {
  edit((d, i) => {
    const form = d.forms[i];
    setLocked(form, [1], true);
    setWing(form, [2], "left");
    form.facing = form.points.map((_, k) => (k === 0 ? 90 : null));
  });
  const before = get();
  const form = before.data.forms[0];
  const ids = movable(form, [4, 1, 0, 2, 3]);
  expect(ids).toEqual([4, 0, 3]);
  for (const next of [
    cycle(form.points, ids, 1),
    transformGroup(form.points, ids, defaultStage, {
      ...identity,
      scaleX: 0.5,
      scaleY: 0.75,
    })!,
  ]) {
    edit((d, i) => {
      d.forms[i].points = next;
    });
    const { data, past } = get();
    expect(past).toHaveLength(before.past.length + 1);
    expect(data.dancers).toEqual(before.data.dancers);
    expect(data.forms[0]).toEqual({ ...form, points: next });
    for (const i of [1, 2, 5, 6, 7]) expect(next[i]).toEqual(form.points[i]);
    expect(next[0]).not.toEqual(form.points[0]);
    historyStep();
    expect(get().data).toEqual(before.data);
  }
});
