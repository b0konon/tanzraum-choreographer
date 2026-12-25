import type { PathControl, Point } from "./model";

export function isCubic(
  control: PathControl | null | undefined,
): control is [Point, Point] {
  return Array.isArray(control?.[0]);
}

export function pathMoves(
  from: Point,
  to: Point,
  control?: PathControl | null,
) {
  const differs = ([x, y]: Point) => x !== from[0] || y !== from[1];
  if (differs(to)) return true;
  if (!control) return false;
  return isCubic(control) ? control.some(differs) : differs(control);
}

export function pathPoint(
  from: Point,
  to: Point,
  control: PathControl | null | undefined,
  t: number,
): Point {
  if (!control)
    return [from[0] + t * (to[0] - from[0]), from[1] + t * (to[1] - from[1])];
  const u = 1 - t;
  if (isCubic(control)) {
    const [a, b] = control;
    const axis = (i: number) =>
      u ** 3 * from[i] + 3 * u * t * (u * a[i] + t * b[i]) + t ** 3 * to[i];
    return [axis(0), axis(1)];
  }
  return [
    u * u * from[0] + 2 * t * u * control[0] + t * t * to[0],
    u * u * from[1] + 2 * t * u * control[1] + t * t * to[1],
  ];
}

// Position is origin + t * v + t² * a + t³ * b, in the caller's coordinate system.
export function motion([x, y]: Point, to: Point, control?: PathControl | null) {
  const dx = to[0] - x,
    dy = to[1] - y;
  if (isCubic(control)) {
    const [a, b] = control;
    const vx = 3 * (a[0] - x),
      vy = 3 * (a[1] - y);
    const ax = 3 * (b[0] - a[0]) - vx,
      ay = 3 * (b[1] - a[1]) - vy;
    return { x, y, vx, vy, ax, ay, bx: dx - vx - ax, by: dy - vy - ay };
  }
  const vx = control ? 2 * (control[0] - x) : dx,
    vy = control ? 2 * (control[1] - y) : dy;
  return { x, y, vx, vy, ax: dx - vx, ay: dy - vy, bx: 0, by: 0 };
}

type Motion = ReturnType<typeof motion>;

// Adaptive Simpson integration refines around tight bends and reversals.
function cubicLength({ vx, vy, ax, ay, bx, by }: Motion) {
  const speed = (t: number) =>
    Math.hypot(vx + t * (2 * ax + 3 * t * bx), vy + t * (2 * ay + 3 * t * by));
  function integrate(
    lo: number,
    hi: number,
    left: number,
    middle: number,
    right: number,
    tolerance: number,
    depth: number,
  ): number {
    const mid = (lo + hi) / 2;
    const a = speed((lo + mid) / 2),
      b = speed((mid + hi) / 2);
    const coarse = ((hi - lo) / 6) * (left + 4 * middle + right);
    const fine = ((hi - lo) / 12) * (left + 4 * a + 2 * middle + 4 * b + right);
    const correction = (fine - coarse) / 15;
    if (!depth || Math.abs(correction) <= tolerance) return fine + correction;
    return (
      integrate(lo, mid, left, a, middle, tolerance / 2, depth - 1) +
      integrate(mid, hi, middle, b, right, tolerance / 2, depth - 1)
    );
  }
  // A short reversal can fall entirely between quadrature samples.
  // Split wherever either velocity component changes sign first.
  const cuts = [
    ...roots([vx, 2 * ax, 3 * bx]),
    ...roots([vy, 2 * ay, 3 * by]),
    1,
  ].sort((a, b) => a - b);
  let length = 0,
    lo = 0;
  for (const hi of cuts) {
    length += integrate(
      lo,
      hi,
      speed(lo),
      speed((lo + hi) / 2),
      speed(hi),
      1e-10,
      26,
    );
    lo = hi;
  }
  return length;
}

export function pathLength(path: Motion) {
  const { vx, vy, ax, ay, bx, by } = path;
  if (bx || by) return cubicLength(path);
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

// Isolate roots on [0, 1] by recursively partitioning at derivative
// roots. Each interval is monotone, even for very closely spaced crossings.
export function roots(
  coefficients: number[],
  evaluateAt?: (t: number) => number,
): number[] {
  while (coefficients.at(-1) === 0) coefficients.pop();
  if (coefficients.length < 2) return [];
  if (coefficients.length === 2) {
    const t = -coefficients[0] / coefficients[1];
    return t > 0 && t < 1 ? [t] : [];
  }
  const derivative = coefficients.slice(1).map((c, i) => c * (i + 1));
  const evaluate =
    evaluateAt ??
    ((t: number) => {
      let value = 0;
      for (let i = coefficients.length - 1; i >= 0; i--)
        value = value * t + coefficients[i];
      return value;
    });
  const result: number[] = [];
  let start = 0;
  for (const end of [...roots(derivative), 1]) {
    const left = evaluate(start),
      right = evaluate(end);
    if (left * right < 0) {
      let lo = start,
        hi = end;
      for (let step = 0; step < 52; step++) {
        const mid = (lo + hi) / 2;
        if (evaluate(mid) < 0 === left < 0) lo = mid;
        else hi = mid;
      }
      result.push((lo + hi) / 2);
    }
    if (right === 0 && end < 1) result.push(end);
    start = end;
  }
  return result;
}

// The derivative of squared separation is twice relative position dotted
// with relative velocity, a polynomial of degree at most five.
export function closestPass(p: Motion, q: Motion) {
  const x = p.x - q.x,
    y = p.y - q.y;
  const vx = p.vx - q.vx,
    vy = p.vy - q.vy;
  const ax = p.ax - q.ax,
    ay = p.ay - q.ay;
  const bx = p.bx - q.bx,
    by = p.by - q.by;
  const norm = vx * vx + vy * vy;
  const dot = x * vx + y * vy;
  if (!ax && !ay && !bx && !by) {
    const t = norm ? Math.min(1, Math.max(0, -dot / norm)) : 0;
    return { t, distance: Math.hypot(x + t * vx, y + t * vy) };
  }
  // Evaluate the final dot product in factored form to avoid cancellation
  // near a close pass at low relative speed.
  const slope = (t: number) =>
    (x + t * (vx + t * (ax + t * bx))) * (vx + t * (2 * ax + 3 * t * bx)) +
    (y + t * (vy + t * (ay + t * by))) * (vy + t * (2 * ay + 3 * t * by));
  const candidates = roots(
    [
      dot,
      norm + 2 * (x * ax + y * ay),
      3 * (vx * ax + vy * ay + x * bx + y * by),
      2 * (ax * ax + ay * ay) + 4 * (vx * bx + vy * by),
      5 * (ax * bx + ay * by),
      3 * (bx * bx + by * by),
    ],
    slope,
  );
  let best = { t: 0, distance: Infinity };
  for (const t of candidates) {
    const distance = Math.hypot(
      x + t * (vx + t * (ax + t * bx)),
      y + t * (vy + t * (ay + t * by)),
    );
    if (distance < best.distance) best = { t, distance };
  }
  return best;
}
