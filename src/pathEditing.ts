import { clamp } from "./editor";
import type { Formation, PathControl, Point } from "./model";
import { isCubic, pathPoint } from "./paths";

// The handle sits on the curve halfway through the move. The stored control
// point must stay on the floor, which limits how far the handle can travel.
export function bendThrough(from: Point, to: Point, middle: Point) {
  const straight = pathPoint(from, to, null, 0.5);
  if (Math.hypot(middle[0] - straight[0], middle[1] - straight[1]) < 0.01)
    return null;
  const axis = (i: 0 | 1) =>
    clamp(2 * middle[i] - (from[i] + to[i]) / 2, 0, 100);
  return [axis(0), axis(1)] as Point;
}

export const onFloor = ([x, y]: Point): Point => [
  clamp(x, 0, 100),
  clamp(y, 0, 100),
];

// Swap between one handle and two. A second handle keeps the path and its pace
// exactly, except where a wing would put a handle off the floor. Going back
// keeps the halfway point, so an even S-curve becomes straight.
export function toggleSCurve(
  from: Point,
  to: Point,
  control: PathControl | null,
): PathControl | null {
  if (isCubic(control))
    return bendThrough(from, to, pathPoint(from, to, control, 0.5));
  const toward = (end: Point, target: Point, t: number) =>
    onFloor(pathPoint(end, target, null, t));
  return control
    ? [toward(from, control, 2 / 3), toward(to, control, 2 / 3)]
    : [toward(from, to, 1 / 3), toward(from, to, 2 / 3)];
}

export function sameControl(a: PathControl | null, b: PathControl | null) {
  return String(a) === String(b);
}

export function setControl(
  form: Formation,
  i: number,
  value: PathControl | null,
) {
  const controls = form.controls ?? form.points.map(() => null);
  controls[i] = value;
  if (controls.some(Boolean)) form.controls = controls;
  else delete form.controls;
}

export const holds = (from: Point, to: Point) =>
  Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.01;
