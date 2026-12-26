import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { defaultStage } from "../src/formations";
import {
  sample,
  type Formation,
  type PathControl,
  type Point,
} from "../src/model";
import {
  bendThrough,
  holds,
  onFloor,
  sameControl,
  setControl,
  toggleSCurve,
} from "../src/pathEditing";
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
const sCurve = (html: string) => html.match(/<button[^>]*sCurve[^>]*>/)![0];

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

test("a second handle keeps the path and its pace", () => {
  const from: Point = [20, 30],
    to: Point = [60, 50];
  for (const control of [null, [35, 80]] as (Point | null)[]) {
    const double = toggleSCurve(from, to, control);
    for (const t of [0, 0.2, 0.5, 0.9, 1]) {
      const before = pathPoint(from, to, control, t),
        after = pathPoint(from, to, double, t);
      expect(after[0]).toBeCloseTo(before[0]);
      expect(after[1]).toBeCloseTo(before[1]);
    }
  }
});
test("second handles stay on the floor for entrances and exits", () => {
  const entrance = toggleSCurve([-10, 40], [2, 40], null) as [Point, Point],
    exit = toggleSCurve([98, 40], [110, 40], [100, 0]) as [Point, Point];
  for (const [x, y] of [...entrance, ...exit]) {
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(100);
    expect(y).toBeGreaterThanOrEqual(0);
  }
  expect(onFloor([-4, 130])).toEqual([0, 100]);
});
test("going back to one handle keeps the halfway point", () => {
  const from: Point = [10, 50],
    to: Point = [70, 50];
  const lopsided: PathControl = [[30, 10], [50, 60]];
  const single = toggleSCurve(from, to, lopsided);
  const before = pathPoint(from, to, lopsided, 0.5),
    after = pathPoint(from, to, single, 0.5);
  expect(after[0]).toBeCloseTo(before[0]);
  expect(after[1]).toBeCloseTo(before[1]);
  expect(toggleSCurve(from, to, [[30, 10], [50, 90]])).toBeNull();
});
test("unchanged curves are recognized so they add no undo step", () => {
  expect(sameControl([[1, 2], [3, 4]], [[1, 2], [3, 4]])).toBe(true);
  expect(sameControl([[1, 2], [3, 4]], [[1, 2], [3, 5]])).toBe(false);
  expect(sameControl([1, 2], [[1, 2], [3, 4]])).toBe(false);
  expect(sameControl(null, null)).toBe(true);
  expect(sameControl(null, [0, 0])).toBe(false);
});
test("S-curves draw both handles for the chosen dancer only", () => {
  const draw = (chosen?: number) =>
    renderToStaticMarkup(
      createElement(PathLayer, {
        points: forms[0].points,
        next: forms[1].points,
        controls: forms[0].points.map((): PathControl => [
          [40, 60],
          [20, 10],
        ]),
        dancers,
        chosen,
      }),
    );
  expect(draw(0)).toContain("M12 13C40 60 20 10 9 26");
  expect(draw(0).match(/pathTether/g)).toHaveLength(2);
  expect(draw()).not.toContain("pathTether");
});
test("the path bar offers the S-curve wherever a path can be curved", () => {
  const double = structuredClone(forms[0]);
  setControl(double, 0, [[40, 60], [20, 10]]);
  const plain = bar(forms[0], forms[1]),
    curved = bar(double, forms[1]);
  expect(sCurve(plain)).toContain('aria-pressed="false"');
  expect(sCurve(plain)).not.toContain("disabled");
  expect(sCurve(curved)).toContain('aria-pressed="true"');
  expect(curved).toContain("Mia (S-curve)");
  expect(curved).toContain("Drag 1 and 2");
  expect(straighten(curved)).not.toContain("disabled");
  for (const stuck of [
    bar(forms[5]),
    bar({ ...forms[0], travel: 0 }, forms[1]),
    bar(forms[0], forms[0]),
  ])
    expect(sCurve(stuck)).toContain("disabled");
});
