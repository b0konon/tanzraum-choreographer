import type { Formation } from "./model";

export type Range = { first: number; last: number };
export type PasteMode = "before" | "after" | "replace";
export type Impact = {
  /** Seconds that later formations move by. Negative means earlier. */
  shift: number;
  /** The first formation after the change, with its old and new start. */
  later?: { index: number; name: string; from: number; to: number };
  length: { from: number; to: number };
  /** Moves that lose custom paths or timings because they lead elsewhere. */
  reset: string[];
  /** Formations whose dancers jump because no travel time is set. */
  jumps: string[];
};

const seconds = (forms: readonly Formation[]) =>
  forms.reduce((sum, form) => sum + form.duration, 0);
export const rangeSeconds = (
  forms: readonly Formation[],
  { first, last }: Range,
) => seconds(forms.slice(first, last + 1));

const custom = ({ controls, timings }: Formation) =>
  Boolean(controls?.some(Boolean) || timings?.some(Boolean));
const differs = (a: Formation, b: Formation) =>
  a.points.some(
    ([x, y], i) =>
      (a.wings?.[i] ?? null) !== (b.wings?.[i] ?? null) ||
      Math.hypot(x - b.points[i][0], y - b.points[i][1]) > 1e-6,
  );

/** What happens to the rest of the routine when `block` takes `count` places. */
function splice(
  forms: readonly Formation[],
  at: number,
  count: number,
  block: readonly Formation[],
): Impact {
  const from = seconds(forms),
    shift = seconds(block) - seconds(forms.slice(at, at + count)),
    next = forms[at + count],
    start = seconds(forms.slice(0, at + count));
  const reset = new Set<string>(),
    jumps = new Set<string>();
  const join = (form?: Formation, to?: Formation) => {
    if (!form) return;
    if (custom(form)) reset.add(form.name);
    if (to && !form.travel && differs(form, to)) jumps.add(form.name);
  };
  const before = forms[at - 1],
    tail = block[block.length - 1];
  join(before, block[0] ?? next);
  if (next) join(tail, next);
  return {
    shift,
    later: next && {
      index: at + count,
      name: next.name,
      from: start,
      to: start + shift,
    },
    length: { from, to: from + shift },
    reset: [...reset],
    jumps: [...jumps],
  };
}

export const cutImpact = (
  forms: readonly Formation[],
  { first, last }: Range,
) => splice(forms, first, last - first + 1, []);

export const pasteImpact = (
  forms: readonly Formation[],
  { first, last }: Range,
  mode: PasteMode,
  block: readonly Formation[],
) =>
  splice(
    forms,
    mode === "after" ? last + 1 : first,
    mode === "replace" ? last - first + 1 : 0,
    block,
  );

/** The first tap starts a range, the second ends it, a third starts over. */
export type Picked = Range & { anchor: number | null };
export function pick(
  { first, anchor }: Picked,
  i: number,
  extend = false,
): Picked {
  const from = anchor ?? (extend ? first : null);
  return from === null
    ? { first: i, last: i, anchor: i }
    : { first: Math.min(from, i), last: Math.max(from, i), anchor: null };
}
