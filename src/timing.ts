import type { Formation, MoveTiming } from "./model";

export function validTiming(value: unknown): value is MoveTiming {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    0 <= value[0] &&
    value[0] < value[1] &&
    value[1] <= 1
  );
}

export function moveProgress(progress: number, timing?: MoveTiming | null) {
  const local = timing
    ? (progress - timing[0]) / (timing[1] - timing[0])
    : progress;
  return Math.max(0, Math.min(1, local));
}

export function setTiming(
  form: Formation,
  ids: number[],
  timing: MoveTiming | null,
): void {
  if (timing && !validTiming(timing)) return;
  const timings = form.timings ?? form.points.map(() => null);
  for (const i of ids) {
    if (!Number.isInteger(i) || !form.points[i]) continue;
    timings[i] =
      timing && (timing[0] > 0 || timing[1] < 1) ? [...timing] : null;
  }
  if (timings.some(Boolean)) form.timings = timings;
  else delete form.timings;
}
