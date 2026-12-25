import { metric } from "./formations";
import type { Formation, Point, Stage } from "./model";

const tau = 2 * Math.PI;
const distance = ([x, y]: Point, [u, v]: Point) => Math.hypot(x - u, y - v);
const lerp = ([x, y]: Point, [u, v]: Point, t: number): Point => [
  x + t * (u - x),
  y + t * (v - y),
];

type Path = {
  order: number[];
  positions: number[];
  at: (t: number) => Point;
  closed?: boolean;
};

// Use well-separated reference points to avoid fitting a very large circle
// through a nearly straight line. Coordinates here are in stage metres.
function outline(ids: number[], p: Point[], aspect = 1): Path | undefined {
  let a = p[ids[0]],
    b = a;
  for (const i of ids)
    for (const j of ids)
      if (distance(p[i], p[j]) > distance(a, b)) [a, b] = [p[i], p[j]];
  const span = distance(a, b);
  if (!span) return;
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const cross = ([x, y]: Point) => dx * (y - a[1]) - dy * (x - a[0]);
  const c = ids
    .map((i) => p[i])
    .reduce((u, v) => (Math.abs(cross(u)) > Math.abs(cross(v)) ? u : v));
  if (Math.abs(cross(c)) < 1e-6 * span * span) {
    const t = (i: number) => distance(a, p[i]) / span;
    const order = [...ids].sort((i, j) => t(i) - t(j));
    return { order, positions: order.map(t), at: (t) => lerp(a, b, t) };
  }
  if (ids.length < 4 || Math.abs(cross(c)) < 0.05 * span * span) return;

  // Also recognize the editor's axis-aligned elliptical rings by scaling
  // their bounding box to a square before fitting the circumcircle.
  const extent = (k: number) => {
    const values = ids.map((i) => p[i][k]);
    return Math.max(...values) - Math.min(...values);
  };
  const scales = new Set([1, aspect, extent(0) / extent(1)]);
  // A semicircle preset can stretch with the stage. Its endpoints span
  // the diameter, so any interior point determines the vertical scale.
  if (Math.abs(dy) < 1e-8 && c[1] !== a[1]) {
    const radius = Math.abs(dx) / 2;
    const offset = c[0] - (a[0] + b[0]) / 2;
    scales.add(Math.sqrt(radius ** 2 - offset ** 2) / Math.abs(c[1] - a[1]));
  }
  for (const scale of scales) {
    const u = c[0] - a[0],
      v = (c[1] - a[1]) * scale,
      h = dy * scale;
    const d = 2 * (dx * v - h * u),
      l = dx * dx + h * h,
      m = u * u + v * v;
    const x = a[0] + (l * v - m * h) / d,
      y = a[1] * scale + (dx * m - u * l) / d;
    const r = Math.hypot(a[0] - x, a[1] * scale - y);
    if (
      !ids.every(
        (i) =>
          Math.abs(Math.hypot(p[i][0] - x, p[i][1] * scale - y) - r) <
          r * 0.001,
      )
    )
      continue;
    const angle = (i: number) => Math.atan2(p[i][1] * scale - y, p[i][0] - x);
    const order = [...ids].sort((i, j) => angle(i) - angle(j));
    const steps = order.map(
      (i, k) => (angle(order[(k + 1) % order.length]) - angle(i) + tau) % tau,
    );
    const largest = Math.max(...steps),
      cut = steps.indexOf(largest);
    const step = (tau - largest) / (order.length - 1);
    if (steps.some((s, k) => k !== cut && Math.abs(s - step) > step * 0.03))
      continue;
    const closed = largest < step * 1.03;
    order.push(...order.splice(0, cut + 1));
    const start = angle(order[0]);
    return {
      order,
      closed,
      positions: order.map((i) => (angle(i) - start + tau) % tau),
      at: (t) => [
        x + r * Math.cos(start + t),
        (y + r * Math.sin(start + t)) / scale,
      ],
    };
  }
}

function rows(ids: number[], p: Point[], axis: number): Path[] | undefined {
  const groups = new Map<number, number[]>();
  for (const i of ids) {
    const key = p[i][axis];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(i);
  }
  if (![...groups.values()].some((g) => g.length >= 3)) return;
  return [...groups.values()].flatMap((group) => {
    const path = group.length >= 2 && outline(group, p);
    return path ? [path] : [];
  });
}

// Work in original roster order. Only the returned coordinates are changed.
export function redistributeGaps(
  form: Formation,
  stage: Stage,
  missing: ReadonlySet<number>,
  absent: ReadonlySet<number>,
): Point[] | undefined {
  const ids = form.points.flatMap((_, i) => (form.wings?.[i] ? [] : [i]));
  const kept = ids.filter((i) => !missing.has(i));
  if (!kept.length || kept.length === ids.length) return;
  const fixed = (i: number) => absent.has(i) || !!form.locked?.[i];
  const p = form.points.map((point) => metric(point, stage));
  const targets = p.slice();
  const shape = outline(ids, p, stage.width / stage.depth);
  const paths = shape ? [shape] : (rows(ids, p, 1) ?? rows(ids, p, 0));
  if (paths) {
    for (const { order, positions, at, closed } of paths) {
      const live = order.flatMap((i, k) =>
        missing.has(i) ? [] : [{ i, t: positions[k] }],
      );
      if (!live.length || live.length === order.length) continue;
      const anchor = live.findIndex(({ i }) => fixed(i));
      if (closed && anchor < 0) {
        // Least-squares angular offset preserves cyclic order without
        // arbitrarily pinning the first dancer to the start of the ring.
        const step = tau / live.length;
        const phase =
          live.reduce((sum, { t }, k) => sum + t - k * step, 0) / live.length;
        live.forEach(({ i }, k) => (targets[i] = at(phase + k * step)));
        continue;
      }
      if (closed) {
        live.push(
          ...live.splice(0, anchor).map(({ i, t }) => ({ i, t: t + tau })),
        );
        live.push({ i: live[0].i, t: live[0].t + tau });
      }
      const end = positions[positions.length - 1];
      if (live.length === 1 && !fixed(live[0].i))
        targets[live[0].i] = at(end / 2);
      // Split at fixed roles, preserving the original endpoints where free.
      let left = 0;
      for (let right = 1; right < live.length; right++) {
        if (right < live.length - 1 && !fixed(live[right].i)) continue;
        const start = fixed(live[left].i) ? live[left].t : 0;
        const finish = fixed(live[right].i) ? live[right].t : end;
        for (let k = left; k <= right; k++) {
          if (!fixed(live[k].i))
            targets[live[k].i] = at(
              start + ((finish - start) * (k - left)) / (right - left),
            );
        }
        left = right;
      }
    }
  } else {
    // For irregular layouts only draw immediate neighbours partway into
    // the vacancy. Never pull a distant group across an empty stage.
    for (const gap of ids.filter((i) => missing.has(i))) {
      const nearest = Math.min(...kept.map((i) => distance(p[i], p[gap])));
      for (const i of kept) {
        if (fixed(i) || targets[i] !== p[i]) continue;
        const d = distance(p[i], p[gap]);
        const local = Math.min(
          ...kept.filter((j) => j !== i).map((j) => distance(p[i], p[j])),
        );
        if (d && d <= 1.5 * Math.min(nearest, local))
          targets[i] = lerp(
            p[i],
            p[gap],
            Math.min(0.25, stage.spacing / (2 * d)),
          );
      }
    }
  }
  const points = structuredClone(form.points);
  let changed = false;
  for (const i of kept) {
    if (distance(p[i], targets[i]) < 1e-8) continue;
    const [x, y] = targets[i];
    const point: Point = [(100 * x) / stage.width, (100 * y) / stage.depth];
    if (!point.every((v) => v >= 0 && v <= 100)) return;
    for (const j of kept) {
      if (
        i !== j &&
        distance(targets[i], targets[j]) <
          Math.min(stage.spacing, distance(p[i], p[j])) - 1e-8
      )
        return;
    }
    points[i] = point;
    changed = true;
  }
  return changed ? points : undefined;
}
