import type { Facing, Formation, Point, Stage } from "./model";

export function setFacing(form: Formation, ids: number[], value: Facing) {
  const facing = form.facing ?? form.points.map(() => null);
  for (const i of ids) facing[i] = value;
  if (facing.some((v) => v !== null)) form.facing = facing;
  else delete form.facing;
}

export function unlocked(form: Formation, ids: number[]) {
  return ids.filter((i) => !form.locked?.[i]);
}

export function onStage(form: Formation, ids = [...form.points.keys()]) {
  return ids.filter((i) => !form.wings?.[i]);
}

// Position tools leave locked dancers and those waiting in a wing alone.
export function movable(form: Formation, ids: number[]) {
  return onStage(form, unlocked(form, ids));
}

// A dancer waiting at both ends of a move never appears on the floor, even
// when the two wings differ. Without a next formation, only this one counts.
export function staysOff(
  form: Formation,
  next: Formation | undefined,
  i: number,
) {
  return !!form.wings?.[i] && (!next || !!next.wings?.[i]);
}

export function setLocked(form: Formation, ids: number[], value: boolean) {
  const locked = form.locked ?? form.points.map(() => false);
  for (const i of ids) locked[i] = value;
  if (locked.some(Boolean)) form.locked = locked;
  else delete form.locked;
}

export type Operation = "swap" | "row" | "column" | "spaceX" | "spaceY";

export function inBox(points: Point[], a: Point, b: Point) {
  return points.flatMap(([x, y], i) =>
    x >= Math.min(a[0], b[0]) &&
    x <= Math.max(a[0], b[0]) &&
    y >= Math.min(a[1], b[1]) &&
    y <= Math.max(a[1], b[1])
      ? [i]
      : [],
  );
}

// Clamp one shared offset so the group keeps its shape at a stage edge.
export function translate(
  points: Point[],
  ids: number[],
  delta: Point,
): Point[] {
  const selected = new Set(ids);
  const shift = (axis: 0 | 1) => {
    const coords = ids.map((i) => points[i][axis]);
    return Math.max(
      -Math.min(...coords),
      Math.min(100 - Math.max(...coords), delta[axis]),
    );
  };
  const dx = shift(0),
    dy = shift(1);
  return points.map(([x, y], i) =>
    selected.has(i) ? [x + dx, y + dy] : [x, y],
  );
}

export function arrange(points: Point[], ids: number[], operation: Operation) {
  const result = points.map(([x, y]): Point => [x, y]);
  if (ids.length < 2) return result;
  if (operation === "swap") {
    if (ids.length === 2) {
      const [a, b] = ids;
      [result[a], result[b]] = [result[b], result[a]];
    }
    return result;
  }
  const axis = operation === "column" || operation === "spaceX" ? 0 : 1;
  const sorted = [...ids].sort((a, b) => points[a][axis] - points[b][axis]);
  const first = points[sorted[0]][axis],
    last = points[sorted[sorted.length - 1]][axis];
  const center = first + (last - first) / 2;
  sorted.forEach((id, i) => {
    result[id][axis] =
      operation === "row" || operation === "column"
        ? center
        : first + (last - first) * (i / (ids.length - 1));
  });
  return result;
}

// Each dancer takes the spot of the one `steps` later in the order of `ids`,
// wrapping around. Negative steps go back.
export function cycle(points: Point[], ids: number[], steps: number) {
  const result = points.map(([x, y]): Point => [x, y]);
  const count = ids.length;
  ids.forEach((id, k) => {
    const [x, y] = points[ids[(((k + steps) % count) + count) % count]];
    result[id] = [x, y];
  });
  return result;
}

export type Transform = {
  angle: number;
  flipX: boolean;
  flipY: boolean;
  scaleX: number; // Across the stage as previewed, so after rotation.
  scaleY: number;
};
export const identity: Transform = {
  angle: 0,
  flipX: false,
  flipY: false,
  scaleX: 1,
  scaleY: 1,
};

// Reflect in the selection's bounding box, rotate clockwise in metres, then
// stretch along the stage axes, all around the center of that box.
// Reject the whole preview if it would distort the group at a stage edge.
export function transformGroup(
  points: Point[],
  ids: number[],
  stage: Stage,
  transform: Transform,
): Point[] | null {
  const { angle, flipX, flipY, scaleX, scaleY } = transform;
  const neutral = !angle && !flipX && !flipY && scaleX === 1 && scaleY === 1;
  // Rounding below would otherwise nudge points nobody meant to move.
  if (ids.length < 2 || neutral) return points;
  const center = (axis: 0 | 1) => {
    const values = ids.map((i) => points[i][axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  const cx = center(0),
    cy = center(1);
  const radians = (angle * Math.PI) / 180;
  const cos = Math.cos(radians),
    sin = Math.sin(radians);
  const result = points.slice();
  for (const i of ids) {
    const dx = (points[i][0] - cx) * stage.width * (flipX ? -1 : 1);
    const dy = (points[i][1] - cy) * stage.depth * (flipY ? -1 : 1);
    const x = cx + ((dx * cos - dy * sin) * scaleX) / stage.width;
    const y = cy + ((dx * sin + dy * cos) * scaleY) / stage.depth;
    if (x < -1e-8 || x > 100 + 1e-8 || y < -1e-8 || y > 100 + 1e-8) return null;
    result[i] = [
      Math.min(100, Math.max(0, +x.toFixed(10))),
      Math.min(100, Math.max(0, +y.toFixed(10))),
    ];
  }
  return result;
}

// The grabbed marker anchors the group. Keep the final partial grid cell
// accessible on floors whose dimensions aren't multiples of the interval.
export function snapDelta(
  anchor: Point,
  delta: Point,
  stage: Stage,
  step: number,
): Point {
  const axis = (i: 0 | 1, length: number) => {
    const value = ((anchor[i] + delta[i]) * length) / 100;
    const line = Math.round(value / step) * step;
    const target =
      Math.abs(length - value) < Math.abs(line - value) ? length : line;
    return (target * 100) / length - anchor[i];
  };
  return [axis(0, stage.width), axis(1, stage.depth)];
}

// Advance to the next grid line on the requested axis without moving the
// other axis. The last cell can be shorter than a full step.
export function nudgePoints(
  form: Formation,
  ids: number[],
  anchor: number,
  stage: Stage,
  key: string,
  grid: number,
  fine: boolean,
) {
  const horizontal = key === "ArrowLeft" || key === "ArrowRight";
  const sign = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
  const length = horizontal ? stage.width : stage.depth;
  const position = (form.points[anchor][horizontal ? 0 : 1] * length) / 100;
  const distance = grid
    ? sign * (Math.floor((sign * position) / grid + 1e-9) + 1) * grid - position
    : sign * (fine ? 0.05 : 0.25);
  const delta = (distance * 100) / length;
  return translate(
    form.points,
    movable(form, ids),
    horizontal ? [delta, 0] : [0, delta],
  );
}
