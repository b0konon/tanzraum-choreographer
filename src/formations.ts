import type { Point, Stage, Formation } from "./model";
type Layout = { name: string; points: Point[] };
type Issue = {
  kind: "speed" | "spacing" | "collision";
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
      { name: "Center", points: [[50, 50]] },
      { name: "Stage left", points: [[80, 50]] },
      { name: "Stage right", points: [[20, 50]] },
      { name: "Downstage", points: [[50, 85]] },
    ];
  add(
    "Line",
    range(n, (t) => [8 + 84 * t, 50]),
  );
  add(
    "Column",
    range(n, (t) => [50, 8 + 84 * t]),
  );
  add(
    "Diagonal",
    range(n, (t) => [8 + 84 * t, 10 + 80 * t]),
  );
  add(
    "Reverse diagonal",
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
    add(rows === 2 ? "Two rows" : "Three rows", points);
  }
  const v = range(n, (t) => [8 + 84 * t, 12 + 76 * (1 - Math.abs(2 * t - 1))]);
  add("V", v);
  add(
    "Inverted V",
    v.map(([x, y]) => [x, 100 - y]),
  );
  const ring = (count: number, r: number) =>
    range(count, (_, i) => ellipse((2 * Math.PI * i) / count, r));
  const radius = 0.41 * Math.min(stage.width, stage.depth);
  add(
    "Circle",
    ring(n, 0.4).map(([x, y]) => [
      50 + ((x - 50) * radius) / (0.4 * stage.width),
      50 + ((y - 50) * radius) / (0.4 * stage.depth),
    ]),
  );
  add(
    "Semicircle",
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
    add("Diamond", diamond);
    add("Solo + ring", [[50, 50], ...ring(n - 1, 0.41)]);
    add(
      "Two groups",
      [Math.ceil(n / 2), Math.floor(n / 2)].flatMap((count, j) =>
        ring(count, 0.35).map(([x, y]): Point => [
          25 + 50 * j + (x - 50) * 0.5,
          y,
        ]),
      ),
    );
    add(
      "Wave",
      range(n, (t) => [8 + 84 * t, 50 - 31 * Math.sin(t * Math.PI * 2)]),
    );
    add(
      "Spiral",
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

// Both dancers travel over the same time interval. Minimize their relative
// distance continuously so paths crossed at different times do not trigger it.
export function inspectMove(
  points: Point[],
  next: Point[] | null | undefined,
  seconds: number,
  stage: Stage,
) {
  const issues: Issue[] = [];
  let max = 0,
    total = 0;
  const paths = points.map((p, i) => {
    const [x, y] = metric(p, stage),
      [a, b] = metric(next?.[i] ?? p, stage);
    const dx = a - x,
      dy = b - y,
      distance = Math.hypot(dx, dy);
    total += distance;
    max = Math.max(max, distance);
    if (distance > seconds * stage.speed + 1e-8)
      issues.push({ kind: "speed", i, distance, t: 0 });
    return { x, y, dx, dy };
  });
  paths.forEach(({ x, y, dx, dy }, i) => {
    for (let j = 0; j < i; j++) {
      const other = paths[j],
        rx = x - other.x,
        ry = y - other.y;
      const vx = dx - other.dx,
        vy = dy - other.dy;
      const norm = vx * vx + vy * vy;
      const t =
        seconds && norm
          ? Math.min(1, Math.max(0, -(rx * vx + ry * vy) / norm))
          : 0;
      const distance = Math.hypot(rx + t * vx, ry + t * vy);
      if (distance >= stage.spacing - 1e-8) continue;
      if (Math.hypot(rx, ry) < stage.spacing - 1e-8)
        issues.push({
          kind: "spacing",
          i,
          j,
          distance: Math.hypot(rx, ry),
          t: 0,
        });
      // The next formation reports its own endpoint spacing.
      if (
        t > 0 &&
        t < 1 &&
        distance <
          Math.min(
            stage.spacing,
            Math.hypot(rx, ry),
            Math.hypot(rx + vx, ry + vy),
          ) -
            1e-8
      )
        issues.push({ kind: "collision", i, j, distance, t });
    }
  });
  return { issues, max, total };
}

export function recommend(
  form: Pick<Formation, "points" | "travel">,
  stage: Stage,
) {
  return shapes(form.points.length, stage)
    .map(({ name, points }) => {
      const assigned = matchPositions(form.points, points, stage);
      const move = inspectMove(form.points, assigned, form.travel, stage);
      const arrival = inspectMove(assigned, null, 0, stage);
      const warnings =
        move.issues.filter((w) => w.kind !== "spacing").length +
        arrival.issues.length;
      return {
        name,
        points: assigned,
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
