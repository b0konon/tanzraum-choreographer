import type { Formation, MoveTiming } from "./model";
import { timingStep } from "./timingEditing";
import { stagePoints } from "./wings";

export type RippleOrder = "selection" | "left" | "right" | "front" | "back";

interface RipplePlan {
  ids: number[];
  timings: MoveTiming[];
  maxDelay: number;
  error: string | null;
}

export function planRipple(
  form: Formation,
  next: Formation | undefined,
  ids: number[],
  order: RippleOrder,
  delay: number,
): RipplePlan {
  const { travel } = form;
  if (!next || !Number.isFinite(travel) || travel <= 0)
    return {
      ids: [],
      timings: [],
      maxDelay: 0,
      error: "Choose a formation with travel to the next formation.",
    };

  const from = stagePoints(form);
  const to = stagePoints(next);
  const movers = [...new Set(ids)].filter((i) => {
    if (!Number.isInteger(i) || !from[i] || !to[i]) return false;
    if (form.wings?.[i] && next.wings?.[i]) return false;
    const [x, y] = from[i];
    const control = form.controls?.[i];
    return (
      x !== to[i][0] ||
      y !== to[i][1] ||
      (control != null && (x !== control[0] || y !== control[1]))
    );
  });
  if (order !== "selection") {
    const axis = order === "left" || order === "right" ? 0 : 1;
    const direction = order === "left" || order === "back" ? 1 : -1;
    movers.sort((a, b) => direction * (from[a][axis] - from[b][axis]));
  }

  const gaps = movers.length - 1;
  const maxDelay = gaps > 0 ? (travel - timingStep(travel)) / gaps : 0;
  const invalid = (error: string): RipplePlan => ({
    ids: movers,
    timings: [],
    maxDelay,
    error,
  });
  if (gaps < 1) return invalid("Select at least two dancers who move.");
  if (!Number.isFinite(delay) || delay <= 0)
    return invalid("Enter a delay greater than zero.");
  // Allow a decimal limit such as (2.8 - 0.1) / 3 entered as 0.9.
  if (delay - maxDelay > Number.EPSILON * maxDelay)
    return invalid("Reduce the delay or increase the travel time.");

  // Count back from arrival so the final window ends at exactly 1.
  const timings = movers.map<MoveTiming>((_, i) => [
    (i * delay) / travel,
    (travel - (gaps - i) * delay) / travel,
  ]);
  return { ids: movers, timings, maxDelay, error: null };
}
