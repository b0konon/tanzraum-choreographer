import { tr } from "./i18n";
import { clamp, edit, get } from "./editor";
import type { Obstacle, Stage } from "./model";

export const maxObstacles = 100;
export const kindNames = {
  get prop() {
    return tr("Prop");
  },
  zone: "Zone",
} as const;
export type Field = "left" | "front" | "width" | "depth";

/** Small enough for a mic stand, large enough to find again. */
const smallest = 0.05;
const toX = (value: number, stage: Stage) => (value / stage.width) * 100;
const toY = (value: number, stage: Stage) => (value / stage.depth) * 100;

/** Keeps the whole object onstage, moving it before shrinking it. */
export function fit(obstacle: Obstacle): Obstacle {
  const width = Math.min(100, obstacle.width),
    height = Math.min(100, obstacle.height);
  return {
    ...obstacle,
    width,
    height,
    x: clamp(obstacle.x, width / 2, 100 - width / 2),
    y: clamp(obstacle.y, height / 2, 100 - height / 2),
  };
}

/** Center and size in metres, measured from the left and the audience. */
export function measure(o: Obstacle, stage: Stage): Record<Field, number> {
  return {
    left: (o.x * stage.width) / 100,
    front: ((100 - o.y) * stage.depth) / 100,
    width: (o.width * stage.width) / 100,
    depth: (o.height * stage.depth) / 100,
  };
}
/** Sizes can always fill the stage, because the object moves in to fit. */
export function fieldRange(
  o: Obstacle,
  stage: Stage,
  field: Field,
): [number, number] {
  const { width, depth } = measure(o, stage);
  if (field === "width") return [Math.min(smallest, width), stage.width];
  if (field === "depth") return [Math.min(smallest, depth), stage.depth];
  return field === "left"
    ? [width / 2, stage.width - width / 2]
    : [depth / 2, stage.depth - depth / 2];
}
export function withField(
  o: Obstacle,
  stage: Stage,
  field: Field,
  value: number,
): Obstacle {
  return fit(
    field === "left"
      ? { ...o, x: toX(value, stage) }
      : field === "front"
        ? { ...o, y: 100 - toY(value, stage) }
        : field === "width"
          ? { ...o, width: toX(value, stage) }
          : { ...o, height: toY(value, stage) },
  );
}

/** Dragging lands on round numbers. The fields take exact ones. */
const dragStep = (stage: Stage) =>
  Math.min(stage.width, stage.depth) < 3 ? 0.01 : 0.05;
const round = (value: number, step: number) => Math.round(value / step) * step;

/** Moves by a distance in metres. Positive y is toward the audience. */
export function moveBy(
  o: Obstacle,
  stage: Stage,
  dx: number,
  dy: number,
): Obstacle {
  const step = dragStep(stage),
    { left, front } = measure(o, stage);
  // An axis that isn't dragged keeps its exact value.
  return fit({
    ...o,
    x: dx ? toX(round(left + dx, step), stage) : o.x,
    y: dy ? 100 - toY(round(front - dy, step), stage) : o.y,
  });
}

/** -1 is the left or back edge, 1 the right or front edge. */
export type Corner = { x: -1 | 1; y: -1 | 1 };
/** Drags one corner and leaves the opposite one where it is. */
export function resizeBy(
  o: Obstacle,
  stage: Stage,
  corner: Corner,
  dx: number,
  dy: number,
): Obstacle {
  const step = dragStep(stage),
    { width, depth } = measure(o, stage);
  const axis = (
    center: number,
    size: number, // In percent.
    metres: number,
    total: number,
    way: number,
    by: number,
  ) => {
    if (!by) return [center, size];
    const fixed = center - (way * size) / 2,
      room = way > 0 ? 100 - fixed : fixed,
      least = Math.min(smallest, metres),
      wanted = Math.max(least, round(metres + way * by, step));
    const next = Math.min(room, (wanted / total) * 100);
    return [fixed + (way * next) / 2, next];
  };
  const [x, w] = axis(o.x, o.width, width, stage.width, corner.x, dx),
    [y, h] = axis(o.y, o.height, depth, stage.depth, corner.y, dy);
  return fit({ ...o, x, y, width: w, height: h });
}

export function addObstacle(
  obstacles: Obstacle[],
  kind: Obstacle["kind"],
  stage: Stage,
): Obstacle {
  const names = new Set(obstacles.map((o) => o.name.trim().toLowerCase()));
  let n = 1;
  while (names.has(`${kind} ${n}`)) n++;
  const size = kind === "prop" ? 1 : 2,
    width = Math.min(50, toX(size, stage)),
    height = Math.min(50, toY(size, stage));
  // New objects start at the center, or the nearest spot without another one.
  const spots = [50, 35, 65, 20, 80].flatMap((y) =>
    [50, 35, 65, 20, 80].map((x) => [x, y]),
  );
  const [x, y] =
    spots.find(([x, y]) =>
      obstacles.every((o) => Math.hypot(o.x - x, o.y - y) > 5),
    ) ?? spots[0];
  return fit({
    // randomUUID needs a secure page, which a Wi-Fi demo isn't.
    id: crypto.getRandomValues(new Uint32Array(4)).join("-"),
    name: `${kindNames[kind]} ${n}`,
    kind,
    shape: "rect",
    x,
    y,
    width,
    height,
  });
}

/** An object whose name can't be saved yet. */
export const unnamed = (obstacles: Obstacle[]) =>
  obstacles.find((o) => !o.name.trim() || o.name.trim().length > 80);

/** Replaces the routine's objects in one undo step. False if none changed. */
export function saveObstacles(draft: Obstacle[]) {
  const next = draft.map((o) => ({ ...o, name: o.name.trim() }));
  if (unnamed(next) || next.length > maxObstacles) return false;
  if (sameObstacles(next, get().data.obstacles ?? [])) return false;
  edit((data) => {
    if (next.length) data.obstacles = next;
    else delete data.obstacles;
  }, "playhead");
  return true;
}
const keys = [
  "id",
  "name",
  "kind",
  "shape",
  "x",
  "y",
  "width",
  "height",
] as const;
export const sameObstacles = (a: Obstacle[], b: Obstacle[]) =>
  a === b ||
  (a.length === b.length &&
    a.every((o, i) => keys.every((key) => o[key] === b[i][key])));

/** Edits to the draft, so a slip can be undone before saving. */
export type Draft = {
  past: Obstacle[][];
  now: Obstacle[];
  future: Obstacle[][];
  key?: string; // Typing in one field counts as a single step.
};
export const draftOf = (now: Obstacle[] = []): Draft => ({
  past: [],
  now,
  future: [],
});
export function change(draft: Draft, now: Obstacle[], key?: string): Draft {
  if (sameObstacles(draft.now, now)) return draft;
  const typing = key !== undefined && key === draft.key;
  return {
    past: typing ? draft.past : [...draft.past.slice(-79), draft.now],
    now,
    future: [],
    key,
  };
}
export function step(draft: Draft, redo = false): Draft {
  const { past, now, future } = draft;
  const target = (redo ? future : past).at(-1);
  if (!target) return draft;
  return redo
    ? { past: [...past, now], now: target, future: future.slice(0, -1) }
    : { past: past.slice(0, -1), now: target, future: [...future, now] };
}
