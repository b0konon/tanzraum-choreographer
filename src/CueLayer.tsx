import { useMemo } from "react";
import type { StepCue } from "./model";
import { percent, place, type Viewport } from "./timeline";
import "./cue-layer.css";

// More cues at once than this share a row, so the stage keeps its room.
const maxRows = 2;

/**
 * Sorts cues into rows, so those at the same time stay apart. Only times
 * count, so zooming and panning never change the height.
 */
export function cueRows(cues: StepCue[], total: number): StepCue[][] {
  const rows: StepCue[][] = [],
    ends: number[] = [];
  for (const cue of cues
    .filter(({ start }) => start <= total + 1e-6)
    .sort((a, b) => a.start - b.start)) {
    let row = ends.findIndex((end) => end <= cue.start + 1e-6);
    if (row < 0)
      row =
        rows.length < maxRows
          ? rows.push([]) - 1
          : ends.indexOf(Math.min(...ends));
    rows[row].push(cue);
    ends[row] = Math.max(ends[row] ?? 0, cue.end);
  }
  return rows;
}

/**
 * Slim bars that show when there are cues. The scrubber lies on top and takes
 * every pointer. Screen readers get the cues from their own list.
 */
export function CueLayer({
  cues,
  view,
  width,
  total,
}: {
  cues?: StepCue[];
  view: Viewport;
  width: number;
  total: number;
}) {
  const rows = useMemo(() => cueRows(cues ?? [], total), [cues, total]);
  if (!rows.length) return null;
  // Short cues still show up when the whole song fits.
  const least = width > 0 ? 3 / width : 0;
  return (
    <div id="cueLane" aria-hidden>
      {rows.map((row, i) => (
        <div className="cueRow" key={i}>
          {row.map(({ id, start, end }) => {
            // A cue at the very end of the song stays inside.
            const from = Math.min(
                place(view, start),
                place(view, total) - least,
              ),
              to = Math.max(from + least, place(view, Math.min(end, total)));
            return (
              to > 0 &&
              from < 1 && (
                <i
                  key={id}
                  style={{ left: percent(from), width: percent(to - from) }}
                />
              )
            );
          })}
        </div>
      ))}
    </div>
  );
}
