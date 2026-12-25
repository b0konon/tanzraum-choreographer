import type { Obstacle, PathControl, Point } from "./model";
import { isCubic, motion, pathPoint, roots } from "./paths";

// Allow for roundoff in stage percentages when evaluating boundary roots.
const epsilon = 1e-11;

export function containsPoint(o: Obstacle, [x, y]: Point) {
  const dx = Math.abs(x - o.x),
    dy = Math.abs(y - o.y);
  const a = o.width / 2 + epsilon,
    b = o.height / 2 + epsilon;
  return o.shape === "rect"
    ? dx <= a && dy <= b
    : Math.hypot(dx / a, dy / b) <= 1;
}

// A rectangle can first be touched at a crossing or an extremum of
// either coordinate. Include extrema explicitly for repeated roots.
function edgeTimes(c: number[], radius: number) {
  const velocity = c.slice(1).map((v, i) => v * (i + 1));
  return [
    ...roots(velocity),
    ...roots([c[0] - radius, ...c.slice(1)]),
    ...roots([c[0] + radius, ...c.slice(1)]),
  ];
}

// Extrema of squared distance in ellipse coordinates partition the path
// into monotone intervals. Evaluate the derivative in factored form so a
// very narrow pass isn't lost to cancellation in the expanded polynomial.
function ellipseTurns(x: number[], y: number[], o: Obstacle) {
  const slope = Array(6).fill(0);
  const scale = Math.max(o.width, o.height);
  const axes = [
    x.map((v) => v * (o.height / scale)),
    y.map((v) => v * (o.width / scale)),
  ];
  for (const axis of axes)
    for (let i = 0; i < axis.length; i++)
      for (let j = 1; j < axis.length; j++)
        slope[i + j - 1] += axis[i] * j * axis[j];
  return roots(slope, (t) =>
    axes.reduce(
      (sum, [p, v, a, b]) =>
        sum + (p + t * (v + t * (a + t * b))) * (v + t * (2 * a + t * 3 * b)),
      0,
    ),
  );
}

// The caller has already checked the starting position. Obstacles lie
// entirely onstage, so wing entrances and exits need no time rescaling.
export function firstContact(
  o: Obstacle,
  from: Point,
  to: Point,
  control?: PathControl | null,
) {
  const handles = !control ? [] : isCubic(control) ? control : [control];
  const hull = [from, ...handles, to];
  if (
    hull.every(([x]) => x < o.x - o.width / 2 - epsilon) ||
    hull.every(([x]) => x > o.x + o.width / 2 + epsilon) ||
    hull.every(([, y]) => y < o.y - o.height / 2 - epsilon) ||
    hull.every(([, y]) => y > o.y + o.height / 2 + epsilon)
  )
    return null;

  const p = motion(from, to, control);
  const x = [p.x - o.x, p.vx, p.ax, p.bx];
  const y = [p.y - o.y, p.vy, p.ay, p.by];
  const inside = (t: number) =>
    containsPoint(o, pathPoint(from, to, control, t));
  if (o.shape === "rect") {
    const times = [
      ...edgeTimes(x, o.width / 2),
      ...edgeTimes(y, o.height / 2),
      1,
    ];
    return times.sort((a, b) => a - b).find(inside) ?? null;
  }

  let lo = 0;
  for (const end of [...ellipseTurns(x, y, o), 1]) {
    if (inside(end)) {
      let hi = end;
      for (let i = 0; i < 52; i++) {
        const mid = (lo + hi) / 2;
        const [px, py] = pathPoint(from, to, control, mid);
        if (Math.hypot((px - o.x) / o.width, (py - o.y) / o.height) <= 0.5)
          hi = mid;
        else lo = mid;
      }
      return hi;
    }
    lo = end;
  }
  return null;
}
