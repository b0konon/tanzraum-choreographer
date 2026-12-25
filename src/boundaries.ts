import type { Formation } from "./model";

export type BoundaryKind = "end" | "travel";

// Subtracting absolute cue times can leave a half-tenth just below the tie.
function tenths(seconds: number) {
  return Math.round(seconds * 10 + 1e-9) / 10;
}

export function planBoundary(
  forms: readonly Formation[],
  index: number,
  kind: BoundaryKind,
  target: number,
): { duration: number; travel: number; time: number } | null {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= forms.length ||
    (kind !== "end" && kind !== "travel") ||
    !Number.isFinite(target)
  ) return null;

  const last = index === forms.length - 1;
  if (last && kind === "travel") return null;

  let start = 0;
  for (let i = 0; i <= index; i++) {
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
  // Clamp after snapping so imported fractional limits remain exact.
  if (kind === "travel") {
    const end = start + duration;
    const next = Math.min(duration, Math.max(0, tenths(end - target)));
    return { duration, travel: next, time: end - next };
  }

  const minimum = last ? 0.1 : Math.max(0.1, travel);
  const next = Math.min(3600, Math.max(minimum, tenths(target - start)));
  return { duration: next, travel: Math.min(travel, next), time: start + next };
}
