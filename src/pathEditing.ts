import { clamp } from "./editor";
import type { Formation, Point } from "./model";
import { pathPoint } from "./paths";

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

export function setControl(form: Formation, i: number, value: Point | null) {
  const controls = form.controls ?? form.points.map(() => null);
  controls[i] = value;
  if (controls.some(Boolean)) form.controls = controls;
  else delete form.controls;
}

export const holds = (from: Point, to: Point) =>
  Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.01;
