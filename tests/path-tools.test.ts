import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { defaultStage } from "../src/formations";
import { sample, type Formation, type Point } from "../src/model";
import { bendThrough, holds, setControl } from "../src/pathEditing";
import { pathPoint } from "../src/paths";
import { PathBar, PathLayer } from "../src/PathTools";

const { forms, dancers } = sample();
const none = () => {};
const bar = (form: Formation, next?: Formation, who = 0) =>
  renderToStaticMarkup(
    createElement(PathBar, {
      form,
      next,
      controls: form.controls,
      points: form.points,
      dancers,
      stage: defaultStage,
      who,
      onPick: none,
      onReset: none,
      onHide: none,
      onDone: none,
    }),
  );
const straighten = (html: string) => html.match(/<button[^>]*straighten[^>]*>/)![0];

test("the curve passes through the handle halfway through the move", () => {
  const from: Point = [20, 30],
    to: Point = [60, 50],
    middle: Point = [35, 55];
  const point = pathPoint(from, to, bendThrough(from, to, middle), 0.5);
  expect(point[0]).toBeCloseTo(middle[0]);
  expect(point[1]).toBeCloseTo(middle[1]);
});
test("controls stay on the floor and a centered handle is straight", () => {
  expect(bendThrough([10, 10], [20, 10], [100, -40])).toEqual([100, 0]);
  expect(bendThrough([10, 10], [20, 10], [15, 10])).toBeNull();
});
test("setting and resetting a control leaves other dancers alone", () => {
  const form = structuredClone(forms[0]);
  setControl(form, 2, [40, 60]);
  setControl(form, 3, [10, 20]);
  expect(form.controls).toHaveLength(form.points.length);
  setControl(form, 2, null);
  expect(form.controls?.[3]).toEqual([10, 20]);
  setControl(form, 3, null);
  expect(form).not.toHaveProperty("controls");
});
test("paths draw curves, straight lines and the chosen dancer", () => {
  const controls = forms[0].points.map((_, i): Point | null =>
    i ? null : [40, 60],
  );
  const html = renderToStaticMarkup(
    createElement(PathLayer, {
      points: forms[0].points,
      next: forms[1].points,
      controls,
      dancers,
      chosen: 0,
    }),
  );
  expect(html).toContain("M12 13Q40 60 9 26");
  expect(html.match(/d="M[^"]*L/g)).toHaveLength(dancers.length - 1);
  expect(html.match(/class="chosen"/g)).toHaveLength(1);
});
test("the path bar explains why a move cannot be curved", () => {
  expect(bar(forms[5])).toContain("Last formation");
  expect(bar({ ...forms[0], travel: 0 }, forms[1])).toContain("Set time");
  expect(bar(forms[0], forms[0])).toContain("Stays in place");
  expect(holds([1, 2], [1, 2])).toBe(true);
});
test("a straight path cannot be reset and a curved one can", () => {
  const curved = structuredClone(forms[0]);
  setControl(curved, 0, [90, 90]);
  expect(bar(forms[0], forms[1])).toContain("Drag the handle");
  expect(straighten(bar(forms[0], forms[1]))).toContain("disabled");
  expect(straighten(bar(curved, forms[1]))).not.toContain("disabled");
  expect(bar(curved, forms[1])).toContain('class="warn"');
});
