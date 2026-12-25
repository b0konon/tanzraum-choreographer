import { tr } from "./i18n";
import { moveProgress } from "./timing";
import { closestPass, isCubic, motion, pathLength, pathPoint } from "./paths";
import { containsPoint, firstContact } from "./obstacleGeometry";
import type {
  Obstacle,
  Point,
  Stage,
  Formation,
  MoveTiming,
  PathControl,
} from "./model";
type Layout = { name: string; points: Point[] };
export type Issue = {
  kind: "speed" | "spacing" | "collision" | "obstacle";
  obstacleId?: string;
  i: number;
  j?: number;
  distance: number;
  t: number;
};

export const defaultStage = { width: 10, depth: 7, speed: 2, spacing: 0.8 };
export function stageSettings(project: { stage?: Partial<Stage> }) {
  const values = { ...defaultStage };
  for (const key of Object.keys(values) as (keyof Stage)[]) {
    const value = project.stage?.[key];
    if (
      value !== undefined &&
      Number.isFinite(value) &&
      value >= 0.1 &&
      value <= 1000
    )
      values[key] = value;
  }
  return values;
}

function shapes(n: number, stage: Stage): Layout[] {
  const layouts: Layout[] = [];
  const range = (count: number, fn: (t: number, i: number) => Point) =>
    Array.from({ length: count }, (_, i) =>
      fn(count === 1 ? 0.5 : i / (count - 1), i),
    );
  const add = (name: string, points: Point[]) => layouts.push({ name, points });
  const ellipse = (angle: number, r = 0.4): Point => [
    50 + 100 * r * Math.sin(angle),
    50 - 100 * r * Math.cos(angle),
  ];
  if (n === 1)
    return [
      { name: tr("Center"), points: [[50, 50]] },
      { name: tr("Stage left"), points: [[80, 50]] },
      { name: tr("Stage right"), points: [[20, 50]] },
      { name: tr("Downstage"), points: [[50, 85]] },
    ];
  add(
    tr("Line"),
    range(n, (t) => [8 + 84 * t, 50]),
  );
  add(
    tr("Column"),
    range(n, (t) => [50, 8 + 84 * t]),
  );
  add(
    tr("Diagonal"),
    range(n, (t) => [8 + 84 * t, 10 + 80 * t]),
  );
  add(
    tr("Reverse diagonal"),
    range(n, (t) => [8 + 84 * t, 90 - 80 * t]),
  );
  if (n < 3) return layouts;
  for (const rows of [2, 3]) {
    if (n < 2 * rows - 1) continue;
    const points = [];
    for (let i = 0; i < rows; i++) {
      const count = Math.floor(n / rows) + Number(i < n % rows);
      points.push(
        ...range(count, (t) => [8 + 84 * t, 18 + (64 * i) / (rows - 1)]),
      );
    }
    add(rows === 2 ? tr("Two rows") : tr("Three rows"), points);
  }
  const v = range(n, (t) => [8 + 84 * t, 12 + 76 * (1 - Math.abs(2 * t - 1))]);
  add("V", v);
  add(
    tr("Inverted V"),
    v.map(([x, y]) => [x, 100 - y]),
  );
  const ring = (count: number, r: number) =>
    range(count, (_, i) => ellipse((2 * Math.PI * i) / count, r));
  const radius = 0.41 * Math.min(stage.width, stage.depth);
  add(
    tr("Circle"),
    ring(n, 0.4).map(([x, y]) => [
      50 + ((x - 50) * radius) / (0.4 * stage.width),
      50 + ((y - 50) * radius) / (0.4 * stage.depth),
    ]),
  );
  add(
    tr("Semicircle"),
    range(n, (t) => [
      50 - 42 * Math.cos(t * Math.PI),
      78 - 60 * Math.sin(t * Math.PI),
    ]),
  );
  if (n >= 4) {
    const vertices = [
      [50, 8],
      [92, 50],
      [50, 92],
      [8, 50],
    ];
    const diamond: Point[] = [];
    for (const [j, [x, y]] of vertices.entries()) {
      const [u, v] = vertices[(j + 1) % 4];
      const count = Math.floor(n / 4) + Number([0, 2, 1, 3].indexOf(j) < n % 4);
      for (let i = 0; i < count; i++)
        diamond.push([x + ((u - x) * i) / count, y + ((v - y) * i) / count]);
    }
    add(tr("Diamond"), diamond);
    add(tr("Solo + ring"), [[50, 50], ...ring(n - 1, 0.41)]);
    add(
      tr("Two groups"),
      [Math.ceil(n / 2), Math.floor(n / 2)].flatMap((count, j) =>
        ring(count, 0.35).map(([x, y]): Point => [
          25 + 50 * j + (x - 50) * 0.5,
          y,
        ]),
      ),
    );
    add(
      tr("Wave"),
      range(n, (t) => [8 + 84 * t, 50 - 31 * Math.sin(t * Math.PI * 2)]),
    );
    add(
      tr("Spiral"),
      range(n, (t) => ellipse(t * Math.PI * 3, 0.08 + 0.35 * t)),
    );
  }
  return layouts;
}

export function metric(point: Point, stage: Stage): Point {
  const [x, y] = point;
  return [(x * stage.width) / 100, (y * stage.depth) / 100];
}

// Hungarian assignment. Squared stage distances penalize long individual trips.
export function matchPositions(
  from: Point[],
  targets: Point[],
  stage: Stage,
): Point[] {
  const n = from.length;
  const goals = targets.map((p) => metric(p, stage));
  const cost = from.map((p) => {
    const [x, y] = metric(p, stage);
    return goals.map(([a, b]) => (x - a) ** 2 + (y - b) ** 2);
  });
  const zeros = () => Array(n + 1).fill(0);
  const u = zeros(),
    v = zeros(),
    owner = zeros(),
    prev = zeros();
  for (let i = 1; i <= n; i++) {
    owner[0] = i;
    const used = zeros(),
      slack = Array(n + 1).fill(Infinity);
    let j = 0;
    do {
      used[j] = 1;
      const row = owner[j];
      let delta = Infinity,
        next = 0;
      for (let k = 1; k <= n; k++) {
        if (used[k]) continue;
        const reduced = cost[row - 1][k - 1] - u[row] - v[k];
        if (reduced < slack[k]) {
          slack[k] = reduced;
          prev[k] = j;
        }
        if (slack[k] < delta) {
          delta = slack[k];
          next = k;
        }
      }
      for (let k = 0; k <= n; k++) {
        if (used[k]) {
          u[owner[k]] += delta;
          v[k] -= delta;
        } else slack[k] -= delta;
      }
      j = next;
    } while (owner[j]);
    do {
      const k = prev[j];
      owner[j] = owner[k];
      j = k;
    } while (j);
  }
  const result = Array(n);
  for (let j = 1; j <= n; j++) result[owner[j] - 1] = targets[j - 1];
  return result;
}

type Motion = ReturnType<typeof motion>;
const onstage = ([x]: Point) => x >= 0 && x <= 100;

function mapControl(
  control: PathControl | null | undefined,
  transform: (point: Point) => Point,
): PathControl | undefined {
  if (!control) return undefined;
  return isCubic(control)
    ? [transform(control[0]), transform(control[1])]
    : transform(control);
}

// With onstage controls and exactly one wing endpoint, the path crosses
// that edge once. Locate it in the original move's time coordinates.
function edgeTime(
  from: Point,
  to: Point,
  control: PathControl | null | undefined,
  entering: boolean,
) {
  // Measure from the relevant edge to keep tiny offsets near x=100
  // when a curve approaches the boundary with zero horizontal velocity.
  const right = (entering ? from : to)[0] > 100;
  const offset = ([x, y]: Point): Point => [right ? 100 - x : x, y];
  const a = offset(from),
    b = offset(to),
    handles = mapControl(control, offset);
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 52; i++) {
    const t = (lo + hi) / 2;
    if (pathPoint(a, b, handles, t)[0] >= 0 === entering) hi = t;
    else lo = t;
  }
  return (lo + hi) / 2;
}

// Reparameterize the shared onstage interval to [0, 1] for closestPass.
function segment(p: Motion, start: number, end: number) {
  if (start === 0 && end === 1) return p;
  const span = end - start;
  return {
    x: p.x + start * (p.vx + start * (p.ax + start * p.bx)),
    y: p.y + start * (p.vy + start * (p.ay + start * p.by)),
    vx: span * (p.vx + start * (2 * p.ax + 3 * start * p.bx)),
    vy: span * (p.vy + start * (2 * p.ay + 3 * start * p.by)),
    ax: span * span * (p.ax + 3 * start * p.bx),
    bx: span ** 3 * p.bx,
    ay: span * span * (p.ay + 3 * start * p.by),
    by: span ** 3 * p.by,
  };
}

type Move = { path: Motion; timing: MoveTiming; start: number; end: number };

function during(move: Move, start: number, end: number) {
  return segment(
    move.path,
    moveProgress(start, move.timing),
    moveProgress(end, move.timing),
  );
}

// Between consecutive starts and finishes each path is polynomial.
// Include the boundaries themselves, where a minimum need not be smooth.
function closestOnstage(a: Move, b: Move, start: number, end: number) {
  const cuts = [...a.timing, ...b.timing]
    .filter((t) => start < t && t < end)
    .sort((x, y) => x - y);
  let best = { t: start, distance: Infinity };
  let lo = start;
  let final = Infinity;
  for (const hi of [...cuts, end]) {
    const p = during(a, lo, hi);
    const q = during(b, lo, hi);
    const initial = Math.hypot(p.x - q.x, p.y - q.y);
    if (initial < best.distance) best = { t: lo, distance: initial };
    const pass = closestPass(p, q);
    if (pass.distance < best.distance)
      best = { t: lo + (hi - lo) * pass.t, distance: pass.distance };
    if (hi === end) {
      final = Math.hypot(
        p.x - q.x + (p.vx - q.vx) + (p.ax - q.ax) + (p.bx - q.bx),
        p.y - q.y + (p.vy - q.vy) + (p.ay - q.ay) + (p.by - q.by),
      );
      if (final < best.distance) best = { t: hi, distance: final };
    }
    lo = hi;
  }
  return { ...best, final };
}

export function inspectMove(
  points: Point[],
  next: Point[] | null | undefined,
  seconds: number,
  stage: Stage,
  controls?: Formation["controls"],
  timings?: Formation["timings"],
  obstacles?: Obstacle[],
) {
  const issues: Issue[] = [];
  let max = 0,
    total = 0;
  const paths = points.map((p, i) => {
    const to = next?.[i] ?? p;
    if (!onstage(p) && !onstage(to)) return null;
    const control = next?.[i] && controls?.[i];
    const path = motion(
      metric(p, stage),
      metric(to, stage),
      mapControl(control, (point) => metric(point, stage)),
    );
    const distance = pathLength(path);
    total += distance;
    max = Math.max(max, distance);
    const timing: MoveTiming = timings?.[i] ?? [0, 1];
    const span = timing[1] - timing[0];
    if (distance > seconds * span * stage.speed + 1e-8)
      issues.push({ kind: "speed", i, distance, t: timing[0] });
    for (const obstacle of obstacles ?? []) {
      const initial = onstage(p) && containsPoint(obstacle, p);
      const contact = initial
        ? 0
        : seconds > 0 && span > 0 && next?.[i]
          ? firstContact(obstacle, p, to, control)
          : null;
      if (contact !== null)
        issues.push({
          kind: "obstacle",
          obstacleId: obstacle.id,
          i,
          distance: 0,
          t: initial ? 0 : timing[0] + span * contact,
        });
    }
    const edge = (entering: boolean) =>
      timing[0] + span * edgeTime(p, to, control, entering);
    return {
      path,
      timing,
      start: onstage(p) ? 0 : edge(true),
      end: onstage(to) ? 1 : edge(false),
    };
  });
  paths.forEach((move, i) => {
    if (!move) return;
    for (let j = 0; j < i; j++) {
      const pair = paths[j];
      if (!pair) continue;
      const start = Math.max(move.start, pair.start);
      const end = Math.min(move.end, pair.end);
      if (start > end) continue;
      const initial =
        start === 0
          ? Math.hypot(move.path.x - pair.path.x, move.path.y - pair.path.y)
          : Infinity;
      if (initial < stage.spacing - 1e-8)
        issues.push({ kind: "spacing", i, j, distance: initial, t: 0 });
      if (!seconds) continue;
      // Only formation endpoints already have separate spacing checks.
      const { distance, t, final } = closestOnstage(move, pair, start, end);
      const limit = Math.min(
        stage.spacing,
        initial,
        end === 1 ? final : Infinity,
      );
      if (distance < limit - 1e-8)
        issues.push({ kind: "collision", i, j, distance, t });
    }
  });
  return { issues, max, total };
}

export function recommend(
  form: Pick<Formation, "points" | "travel" | "wings">,
  stage: Stage,
  obstacles?: Obstacle[],
) {
  const active = form.points.filter((_, i) => !form.wings?.[i]);
  if (!active.length) return [];
  return shapes(active.length, stage)
    .map(({ name, points }) => {
      const assigned = matchPositions(active, points, stage);
      // Score each dancer/obstacle pair once. Leaving an existing conflict
      // is fine, but remaining inside still counts as an arrival conflict.
      const move = inspectMove(
        active,
        assigned,
        form.travel,
        stage,
        undefined,
        undefined,
        obstacles,
      );
      const arrival = inspectMove(
        assigned,
        null,
        0,
        stage,
        undefined,
        undefined,
        obstacles,
      );
      const occupied = new Set(
        arrival.issues
          .filter((w) => w.kind === "obstacle")
          .map((w) => `${w.i}:${w.obstacleId}`),
      );
      const warnings =
        move.issues.filter(
          (w) =>
            w.kind !== "spacing" &&
            (w.kind !== "obstacle" ||
              (w.t > 0 && !occupied.has(`${w.i}:${w.obstacleId}`))),
        ).length + arrival.issues.length;
      let index = 0;
      return {
        name,
        points: form.points.map((p, i) =>
          form.wings?.[i] ? p : assigned[index++],
        ),
        warnings,
        max: move.max,
        total: move.total,
      };
    })
    .sort(
      (a, b) =>
        a.warnings - b.warnings ||
        Number(a.max < stage.spacing) - Number(b.max < stage.spacing) ||
        a.max - b.max ||
        a.total - b.total,
    );
}
