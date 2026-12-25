import { tr } from "./i18n";
import type { CountMarker, Routine } from "./model";

export function countError(input: Omit<CountMarker, "id">): string | null {
  if (!Number.isFinite(input?.time) || input.time < 0)
    return tr("Enter a non-negative count time.");
  const { count, note } = input;
  if (!Number.isInteger(count) || count < 1 || count > 8)
    return tr("Choose a whole count from 1 to 8.");
  if (
    note !== undefined &&
    (typeof note !== "string" || note.trim().length > 120)
  )
    return tr("Enter a note of at most 120 characters.");
  return null;
}

export function normalizeCount({
  id,
  time,
  count,
  note,
}: CountMarker): CountMarker {
  const marker: CountMarker = { id, time, count };
  if (note?.trim()) marker.note = note.trim();
  return marker;
}

// Find the last recorded count without inferring any beats between taps.
function latest(data: Routine, time: number, inclusive: boolean) {
  const counts = data.counts ?? [];
  let low = 0;
  let high = counts.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const t = counts[mid].time;
    if (t < time || (inclusive && t === time)) low = mid + 1;
    else high = mid;
  }
  return counts[low - 1];
}

export function countAt(data: Routine, time: number): CountMarker | undefined {
  return latest(data, time, true);
}

export function nextCount(data: Routine, time: number): number {
  const previous = latest(data, time, false);
  return previous ? (previous.count % 8) + 1 : 1;
}
