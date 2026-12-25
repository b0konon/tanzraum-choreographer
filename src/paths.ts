import type { Point } from "./model";

export function pathPoint(
  from: Point,
  to: Point,
  control: Point | null | undefined,
  t: number,
): Point {
  if (!control)
    return [from[0] + t * (to[0] - from[0]), from[1] + t * (to[1] - from[1])];
  const u = 1 - t;
  return [
    u * u * from[0] + 2 * t * u * control[0] + t * t * to[0],
    u * u * from[1] + 2 * t * u * control[1] + t * t * to[1],
  ];
}

// Position is origin + t * v + t² * a, in the caller's coordinate system.
export function motion([x, y]: Point, to: Point, control?: Point) {
  const dx = to[0] - x,
    dy = to[1] - y;
  const vx = control ? 2 * (control[0] - x) : dx,
    vy = control ? 2 * (control[1] - y) : dy;
  return { x, y, vx, vy, ax: dx - vx, ay: dy - vy };
}

type Motion = ReturnType<typeof motion>;

export function pathLength({ vx, vy, ax, ay }: Motion) {
  // Integrate speed along the axis of acceleration. The perpendicular
  // component h stays constant, even when the dancer doubles back.
  const a = Math.hypot(ax, ay);
  const chord = Math.hypot(vx + ax, vy + ay);
  if (a <= 1e-6 * chord) return chord;
  const start = (vx * ax + vy * ay) / a;
  const h = Math.abs(vx * ay - vy * ax) / a;
  const integral = (s: number) =>
    (s * Math.hypot(s, h) + (h ? h * h * Math.asinh(s / h) : 0)) / 2;
  return (integral(start + 2 * a) - integral(start)) / (2 * a);
}

// Find the closest interior pass. Relative motion is also quadratic, so
// the derivative of squared separation is cubic. Split at its extrema
// and bisect every negative-to-positive crossing, including narrow passes.
export function closestPass(p: Motion, q: Motion) {
  const x = p.x - q.x,
    y = p.y - q.y;
  const vx = p.vx - q.vx,
    vy = p.vy - q.vy;
  const ax = p.ax - q.ax,
    ay = p.ay - q.ay;
  const norm = vx * vx + vy * vy;
  const dot = x * vx + y * vy;
  if (!ax && !ay) {
    const t = norm ? Math.min(1, Math.max(0, -dot / norm)) : 0;
    return { t, distance: Math.hypot(x + t * vx, y + t * vy) };
  }

  const a = 2 * (ax * ax + ay * ay);
  const b = 3 * (vx * ax + vy * ay);
  const c = norm + 2 * (x * ax + y * ay);
  const slope = (t: number) => ((a * t + b) * t + c) * t + dot;
  const cuts = [0];
  const discriminant = b * b - 3 * a * c;
  if (discriminant > 0) {
    const root = Math.sqrt(discriminant);
    for (const t of [(-b - root) / (3 * a), (-b + root) / (3 * a)])
      if (t > 0 && t < 1) cuts.push(t);
  }
  cuts.push(1);
  let best = { t: 0, distance: Infinity };
  for (let i = 1; i < cuts.length; i++) {
    let lo = cuts[i - 1],
      hi = cuts[i];
    if (slope(lo) >= 0 || slope(hi) <= 0) continue;
    for (let step = 0; step < 52; step++) {
      const mid = (lo + hi) / 2;
      if (slope(mid) < 0) lo = mid;
      else hi = mid;
    }
    const t = (lo + hi) / 2;
    const distance = Math.hypot(x + t * (vx + t * ax), y + t * (vy + t * ay));
    if (distance < best.distance) best = { t, distance };
  }
  return best;
}
