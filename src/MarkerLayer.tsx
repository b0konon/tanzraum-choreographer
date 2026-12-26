import { useMemo } from "react";
import type { SongMarker } from "./model";
import type { Viewport } from "./timeline";
import "./markerLayer.css";

// More overlapping sections than this share a row, so the stage keeps its room.
const maxRows = 2;
// Bookmarks closer than this many pixels become one flag with a count.
const clusterReach = 10;
// Pixels of a flag without its name, and the least that is worth a name.
const bareFlag = 8,
  leastName = 26;
// Pixels between one section and the next.
const sectionGap = 3;

const isSection = (m: SongMarker): m is SongMarker & { end: number } =>
  m.end !== undefined && m.end > m.start;

export type MarkerRow = {
  sections: (SongMarker & { end: number })[]; // In the order they are painted.
  points: SongMarker[];
};

/**
 * Sorts markers into rows. Only times count, so zooming and panning never
 * change the height. Empty if nothing starts within the routine.
 */
export function markerRows(markers: SongMarker[], total: number): MarkerRow[] {
  const inside = markers
    .filter((m) => m.start <= total + 1e-6)
    .sort((a, b) => a.start - b.start || (b.end ?? 0) - (a.end ?? 0));
  const rows: MarkerRow[] = [],
    ends: number[] = [];
  for (const m of inside.filter(isSection)) {
    let row = ends.findIndex((end) => end <= m.start + 1e-6);
    if (row < 0)
      row =
        rows.length < maxRows
          ? rows.push({ sections: [], points: [] }) - 1
          : ends.indexOf(Math.min(...ends));
    rows[row].sections.push(m);
    ends[row] = Math.max(ends[row] ?? 0, m.end);
  }
  for (const m of inside) {
    if (isSection(m)) continue;
    if (!rows.length) rows.push({ sections: [], points: [] });
    // Beside the sections if a row is free there, otherwise on top of one.
    const free = rows.find(
      ({ sections }) =>
        !sections.some((s) => s.start <= m.start && m.start < s.end),
    );
    (free ?? rows[0]).points.push(m);
  }
  return rows;
}

/** A generous guess, since a name that turns out longer only gets an ellipsis. */
function nameWidth(name: string) {
  let width = 0;
  for (const c of name)
    width += c > "\u2e80" ? 13 : c !== c.toLowerCase() ? 8.7 : 7;
  return width;
}

type Span = { from: number; to: number };
export type SectionPlace = Span & {
  marker: SongMarker;
  cutLeft: boolean; // Continues out of view.
  cutRight: boolean;
  name: Span | null; // The part nothing covers.
};
export type FlagPlace = Span & {
  markers: SongMarker[];
  poles: number[];
  flipped: boolean; // Hangs to the left of its pole.
  text: string; // Empty without room for it.
};

/** Pixel positions of one row, with names kept out of each other's way. */
export function placeRow(
  { sections, points }: MarkerRow,
  view: Viewport,
  width: number,
): { sections: SectionPlace[]; flags: FlagPlace[] } {
  if (!(width > 0) || !(view.span > 0)) return { sections: [], flags: [] };
  const at = (time: number) => ((time - view.start) / view.span) * width;
  const bars = sections
    .map((marker) => ({ marker, from: at(marker.start), to: at(marker.end) }))
    .filter(({ from, to }) => to > 0.01 && from < width - 0.01)
    .map(({ marker, from, to }) => {
      const left = Math.max(0, from);
      return {
        marker,
        cutLeft: from < -0.01,
        cutRight: to > width + 0.01,
        from: left,
        // A very short section still shows up when the whole song fits.
        to: Math.min(width, Math.max(to, left + 3)),
      };
    });

  // Grouped before leaving out what's out of view, so panning regroups nothing.
  const groups: SongMarker[][] = [];
  for (const m of points) {
    const group = groups.at(-1);
    if (group && at(m.start) - at(group[0].start) < clusterReach) group.push(m);
    else groups.push([m]);
  }
  const visible = groups
    .map((group) =>
      group.filter(({ start }) => {
        const x = at(start);
        return x >= -0.01 && x <= width + 0.01;
      }),
    )
    .filter((group) => group.length);
  const flags: FlagPlace[] = [];
  visible.forEach((markers, i) => {
    const poles = markers.map((m) => at(m.start)),
      x = poles[0],
      flipped = width - x < leastName,
      label = markers.length > 1 ? String(markers.length) : markers[0].name,
      need = nameWidth(label) + 14,
      least = Math.min(need, leastName) - 0.01,
      // The section under the flag, which can end right at the pole.
      side = flipped ? poles.at(-1)! - 1 : x + 1,
      host = bars.filter((b) => b.from <= side && b.to > side).at(-1);
    let from = x,
      to = x;
    if (flipped) {
      const pole = poles.at(-1)!;
      from = Math.max(flags.at(-1)?.to ?? 0, pole - need, 0);
      // Leaves the section half of its bar for its own name.
      if (host) from = Math.max(from, (host.from + pole) / 2);
      to = pole;
      if (to - from < least) from = Math.max(0, to - bareFlag);
    } else {
      to = Math.min(x + need, width);
      if (visible[i + 1]) to = Math.min(to, at(visible[i + 1][0].start) - 1);
      for (const b of bars)
        if (b.from > x + 1) to = Math.min(to, b.from);
      if (host && x - host.from < leastName)
        to = Math.min(to, (x + host.to) / 2);
      if (to - from < least) to = Math.min(width, from + bareFlag);
    }
    const text = to - from >= least ? label : "";
    flags.push({ markers, poles, flipped, from, to, text });
  });

  return {
    flags,
    sections: bars.map((bar, i) => {
      let gaps: Span[] = [{ from: bar.from, to: bar.to }];
      for (const above of [...bars.slice(i + 1), ...flags])
        gaps = gaps.flatMap(({ from, to }) =>
          [
            { from, to: Math.min(to, above.from) },
            { from: Math.max(from, above.to), to },
          ].filter((gap) => gap.to > gap.from),
        );
      // The first gap that fits the whole name, or else the widest one.
      const need = nameWidth(bar.marker.name) + 18;
      const name =
        gaps.find((gap) => gap.to - gap.from >= need) ??
        gaps.reduce<Span | null>(
          (best, gap) =>
            best && best.to - best.from >= gap.to - gap.from ? best : gap,
          null,
        );
      return { ...bar, name: name && name.to - name.from >= 20 ? name : null };
    }),
  };
}

/**
 * Saved sections and bookmarks above the waveform. The scrubber lies on top and
 * takes every pointer. Screen readers get the markers from their own list.
 */
export function MarkerLayer({
  markers,
  view,
  width,
  total,
}: {
  markers?: SongMarker[];
  view: Viewport;
  width: number;
  total: number;
}) {
  const rows = useMemo(() => markerRows(markers ?? [], total), [markers, total]);
  if (!rows.length) return null;
  return (
    <div id="markerLane" aria-hidden>
      {rows.map((row, i) => {
        const { sections, flags } = placeRow(row, view, width);
        return (
          <div className="markerRow" key={i}>
            {sections.map(({ marker, from, to, cutLeft, cutRight, name }) => (
              <div
                key={marker.id}
                className={
                  "songSection" +
                  (cutLeft ? " cutLeft" : "") +
                  (cutRight ? " cutRight" : "")
                }
                style={{
                  left: from,
                  width: cutRight
                    ? to - from
                    : Math.max(3, to - from - sectionGap),
                }}
              >
                {name && (
                  <span
                    style={{ left: name.from - from, width: name.to - name.from }}
                  >
                    {marker.name}
                  </span>
                )}
              </div>
            ))}
            {flags.map(({ markers, poles, flipped, from, to, text }) => (
              <div
                key={markers[0].id}
                className={"songPoint" + (flipped ? " flipped" : "")}
                style={{ left: from, width: to - from }}
              >
                {poles.map((x, i) => (
                  <i key={markers[i].id} style={{ left: x - from }} />
                ))}
                <span>{text}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
