import type { Formation } from "./model";

export type BoundaryKind = "end" | "travel";

// Subtracting absolute cue times can leave a half-tenth just below the tie.
function tenths(seconds: number) {
  return Math.round(seconds * 10 + 1e-9) / 10;
}

interface BoundaryOptions {
  ripple?: boolean;
  playhead?: number;
  tolerance?: number;
}

interface BoundaryPlan {
  duration: number;
  travel: number;
  time: number;
  nextDuration?: number;
  snapped?: true;
}

export function planBoundary(
  forms: readonly Formation[],
  index: number,
  kind: BoundaryKind,
  target: number,
  { ripple = true, playhead, tolerance }: BoundaryOptions = {},
): BoundaryPlan | null {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= forms.length ||
    (kind !== "end" && kind !== "travel") ||
    !Number.isFinite(target)
  ) return null;

  const last = index === forms.length - 1;
  if (last && kind === "travel") return null;

  const paired = kind === "end" && !last && !ripple;
  const through = paired ? index + 1 : index;
  let start = 0;
  for (let i = 0; i <= through; i++) {
    const form = forms[i];
    if (
      !form ||
      !Number.isFinite(form.duration) ||
      form.duration < 0.1 ||
      form.duration > 3600 ||
      !Number.isFinite(form.travel) ||
      form.travel < 0 ||
      form.travel > form.duration
    ) return null;
    if (i < index) start += form.duration;
  }

  const { duration, travel } = forms[index];
  // Decimal tolerance edges can differ by one floating-point step.
  const snap =
    playhead !== undefined && Number.isFinite(playhead) &&
    tolerance !== undefined && Number.isFinite(tolerance) && tolerance >= 0 &&
    (target === playhead || (tolerance > 0 &&
      Math.abs(target - playhead) - tolerance <=
        Number.EPSILON * Math.max(Math.abs(target), Math.abs(playhead))));

  if (kind === "travel") {
    const end = start + duration;
    if (snap && playhead >= start && playhead <= end)
      return {
        duration,
        travel: playhead === start ? duration : Math.min(duration, end - playhead),
        time: playhead,
        snapped: true,
      };
    const next = Math.min(duration, Math.max(0, tenths(end - target)));
    return { duration, travel: next, time: end - next };
  }

  const following = paired ? forms[index + 1] : undefined;
  const total = duration + (following?.duration ?? 0);
  const nextMinimum = Math.max(0.1, following?.travel ?? 0);
  // The original duration is always feasible, even when subtracting the
  // following cue's limit from the total loses a few decimal places.
  const minimum = Math.max(0.1, last ? 0 : travel, Math.min(duration, total - 3600));
  const maximum = following
    ? Math.min(3600, Math.max(duration, total - nextMinimum))
    : 3600;
  const snapped = snap && playhead >= start + minimum && playhead <= start + maximum;
  // Clamp after rounding so imported fractional limits remain exact.
  const requested = snapped ? playhead - start : tenths(target - start);
  const next = Math.max(minimum, Math.min(maximum, requested));
  const plan: BoundaryPlan = {
    duration: next,
    travel: Math.min(travel, next),
    time: snapped ? playhead : start + next,
  };
  if (snapped) plan.snapped = true;
  if (following) {
    // Keep an imported limit exact instead of subtracting it twice.
    if (next === duration) plan.nextDuration = following.duration;
    else if (next === total - nextMinimum) plan.nextDuration = nextMinimum;
    else plan.nextDuration = Math.max(nextMinimum, Math.min(3600, total - next));
  }
  return plan;
}
