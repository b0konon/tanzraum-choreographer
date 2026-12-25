import { useMemo } from "react";
import type { CountMarker } from "./model";
import type { Viewport } from "./timeline";
import "./count-layer.css";

// Least pixels between two ticks, and between two numbers.
const tickReach = 3,
  numberReach = 13;
const laneHeight = 16;

/** The 1 starts a phrase and the 5 its second half, so they stay longest. */
const rank = ({ count }: CountMarker) =>
  count === 1 ? 0 : count === 5 ? 1 : count % 2 ? 2 : 3;

/**
 * Leaves out counts that would come closer than `reach` pixels to a stronger
 * one. Works on the whole song, so panning never changes the choice.
 */
export function spread(
  counts: CountMarker[], // By time.
  scale: number, // Pixels per second.
  reach: number,
): CountMarker[] {
  const xs = counts.map(({ time }) => time * scale),
    kept = counts.map(() => false),
    ahead: number[] = [];
  for (let level = 0; level < 4; level++) {
    for (let i = xs.length - 1, next = Infinity; i >= 0; i--) {
      ahead[i] = next;
      if (kept[i]) next = xs[i];
    }
    let last = -Infinity;
    counts.forEach((marker, i) => {
      if (!kept[i]) {
        if (rank(marker) !== level) return;
        if (Math.min(xs[i] - last, ahead[i] - xs[i]) < reach - 1e-6) return;
        kept[i] = true;
      }
      last = xs[i];
    });
  }
  return counts.filter((_, i) => kept[i]);
}

/**
 * Ticks with their numbers right above the waveform. The scrubber lies on top
 * and takes every pointer. Screen readers get the counts from their own list.
 */
export function CountLayer({
  counts,
  view,
  width,
  total,
}: {
  counts?: CountMarker[];
  view: Viewport;
  width: number;
  total: number;
}) {
  const scale = width > 0 && view.span > 0 ? width / view.span : 0;
  const inside = useMemo(
    () => (counts ?? []).filter(({ time }) => time <= total + 1e-6),
    [counts, total],
  );
  const { ticks, numbers } = useMemo(() => {
    const ticks = scale ? spread(inside, scale, tickReach) : [];
    return { ticks, numbers: spread(ticks, scale, numberReach) };
  }, [inside, scale]);
  if (!inside.length) return null;
  const at = ({ time }: CountMarker) => (time - view.start) * scale,
    visible = (marker: CountMarker) =>
      at(marker) >= -0.01 && at(marker) <= width + 0.01;
  const path = (first: boolean) =>
    ticks
      .filter((marker) => (marker.count === 1) === first && visible(marker))
      .map((marker) => `M${at(marker).toFixed(2)} ${laneHeight}v-4`)
      .join("");
  return (
    <div id="countLane" aria-hidden>
      <svg width={width} height={laneHeight}>
        <path className="tick" d={path(false)} />
        <path className="tick one" d={path(true)} />
        {numbers.filter(visible).map((marker) => {
          const { id, count } = marker,
            x = Number(at(marker).toFixed(2));
          return (
            <g key={id} className={count === 1 ? "one" : undefined}>
              {count === 1 && (
                <rect x={x - 6} y="0" width="12" height="12" rx="3" />
              )}
              <text x={x} y="10">
                {count}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
