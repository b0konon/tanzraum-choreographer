import { useMemo } from "react";
import type { CountMarker } from "./model";
import type { Viewport } from "./timeline";
import "./count-layer.css";

// Least pixels between two numbers, two dots, and a dot and a number.
const numberReach = 13,
  dotReach = 5,
  dotSpace = 7;
// With this many pixels for a count, all eight get their number.
const roomy = 20;
const laneHeight = 14;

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

/** The time that most counts last. */
function pace(counts: CountMarker[]) {
  const gaps = counts
    .slice(1)
    .map(({ time }, i) => time - counts[i].time)
    .sort((a, b) => a - b);
  return gaps[gaps.length >> 1] ?? Infinity;
}

/**
 * The 1 and the 5 as numbers, with dots for the counts between them. Close up,
 * every count has its number.
 */
export function placeCounts(counts: CountMarker[], scale: number) {
  if (!scale) return { numbers: [], dots: [] };
  const all = pace(counts) * scale >= roomy,
    numbers = spread(
      counts.filter((marker) => all || rank(marker) < 2),
      scale,
      numberReach,
    );
  const taken = new Set(numbers);
  let i = 0;
  const free = counts.filter((marker) => {
    if (taken.has(marker)) return false;
    while (numbers[i]?.time < marker.time) i++;
    return [numbers[i - 1], numbers[i]].every(
      (n) => !n || Math.abs(n.time - marker.time) * scale >= dotSpace,
    );
  });
  return { numbers, dots: spread(free, scale, dotReach) };
}

/**
 * The counts right above the formations. The scrubber lies on top and takes
 * every pointer. Screen readers get the counts from their own list.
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
  const { numbers, dots } = useMemo(
    () => placeCounts(inside, scale),
    [inside, scale],
  );
  if (!inside.length) return null;
  const at = ({ time }: CountMarker) =>
    Number(((time - view.start) * scale).toFixed(2));
  // The last few pixels have no room for one.
  const visible = (marker: CountMarker) =>
    at(marker) >= -0.01 && at(marker) <= width - 4;
  return (
    <div id="countLane" aria-hidden>
      <svg width={width} height={laneHeight}>
        {dots.filter(visible).map((marker) => (
          <circle key={marker.id} cx={at(marker)} cy="7" r="1.3" />
        ))}
        {numbers.filter(visible).map((marker) => (
          <text
            key={marker.id}
            className={marker.count === 1 ? "one" : undefined}
            x={at(marker)}
            y="11"
          >
            {marker.count}
          </text>
        ))}
      </svg>
    </div>
  );
}
