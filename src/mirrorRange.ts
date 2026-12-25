import type { Facing, Formation, PathControl, Point, Wing } from "./model";
import { isCubic } from "./paths";

const flip = ([x, y]: Point): Point => [100 - x, y];
const flipControl = (control: PathControl | null): PathControl | null =>
  control &&
  (isCubic(control) ? [flip(control[0]), flip(control[1])] : flip(control));
const flipWing = (wing: Wing): Wing =>
  wing && (wing === "left" ? "right" : "left");
const flipFacing = (facing: Facing): Facing =>
  facing === null ? null : (((360 - facing) % 360) as Facing);

// A left-to-right mirrored copy of consecutive formations. Locked dancers move
// too. Joins to neighbouring formations are up to the caller.
export function mirrorRange(forms: readonly Formation[]): Formation[] {
  return forms.map((form) => {
    const copy = structuredClone(form);
    // Read from the source. Points shared within the clone would flip twice.
    copy.points = form.points.map(flip);
    if (form.controls) copy.controls = form.controls.map(flipControl);
    if (form.wings) copy.wings = form.wings.map(flipWing);
    if (form.facing) copy.facing = form.facing.map(flipFacing);
    return copy;
  });
}
