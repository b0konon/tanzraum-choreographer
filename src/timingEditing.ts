import { clamp } from "./editor";
import { number } from "./i18n";
import type { MoveTiming } from "./model";

// Tenths of a second, or finer when the whole move is shorter than a second.
export const timingStep = (travel: number) => Math.min(0.1, travel / 10);

export const seconds = (value: number) =>
  number(Number(value.toFixed(2))) + " s";

// Move the start (0) or finish (1) to a number of seconds into the travel time.
// Null means the dancer uses all of it.
export function adjustTiming(
  timing: MoveTiming | null | undefined,
  edge: 0 | 1,
  target: number,
  travel: number,
): MoveTiming | null {
  const step = timingStep(travel),
    gap = step / travel;
  const [start, end] = timing ?? [0, 1];
  // The end of the travel time is a stop even when it falls between steps.
  const grid = Math.round(target / step) * step;
  const near = Math.abs(travel - target) < Math.abs(grid - target);
  const value = Number(((near ? travel : grid) / travel).toFixed(9));
  const next: MoveTiming = edge
    ? [start, clamp(value, Math.min(1, start + gap), 1)]
    : [clamp(value, 0, Math.max(0, end - gap)), end];
  return next[0] === 0 && next[1] === 1 ? null : next;
}
