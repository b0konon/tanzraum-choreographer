import type { Formation } from "./model";

const longest = 3600;

/** What one remaining formation becomes so that later ones keep their start. */
export interface GapPlan {
  index: number; // Before the deletion.
  duration: number;
  travel: number;
  short: boolean; // The limit is reached, so later formations start earlier.
}

/**
 * Plans who takes over the time of a deleted formation. The one before it holds
 * longer, then makes the deleted one's move at the same moment. If the first is
 * deleted, the next one starts at 0 instead. Nothing follows the last one.
 */
export function planGap(
  forms: readonly Formation[],
  deleted: number,
): GapPlan | null {
  if (deleted < 0 || deleted >= forms.length - 1) return null;
  const first = deleted === 0,
    index = first ? 1 : deleted - 1,
    from = first ? 0 : index,
    { travel } = forms[first ? 1 : deleted],
    sum = forms[from].duration + forms[from + 1].duration;
  if (sum > longest)
    return { index, duration: longest, travel, short: true };

  const until = (i: number) =>
    forms.slice(0, i).reduce((total, form) => total + form.duration, 0);
  const start = until(from),
    end = until(from + 2);
  // 0.1 + 0.2 should read 0.3. But the routine must not end even one
  // floating-point step early, or a loop or section up to its end is dropped.
  let duration = Number(sum.toFixed(9));
  if (Math.abs(duration - sum) > 1e-12 || start + duration < end)
    duration = Math.max(sum, end - start);
  while (start + duration < end) duration += Number.EPSILON * end;
  duration = Math.min(longest, duration);
  return { index, duration, travel: Math.min(travel, duration), short: false };
}
