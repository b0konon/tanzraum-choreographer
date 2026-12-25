import { tr } from "./i18n";
import { countError, normalizeCount } from "./counts";
import { edit, end, get } from "./editor";
import type { CountMarker } from "./model";

type Input = Omit<CountMarker, "id">;

export function saveCount(input: Input & { id?: string }): string | null {
  if (input?.id === undefined) return saveCounts([input]);
  const previous = get().data.counts?.find(({ id }) => id === input.id);
  if (!previous) return tr("This count no longer exists.");
  return writeCounts([input], previous);
}

export function saveCounts(inputs: Input[]): string | null {
  if (!Array.isArray(inputs)) return tr("Invalid count markers.");
  if (!inputs.length) return null;
  return writeCounts(inputs);
}

function writeCounts(inputs: Input[], previous?: CountMarker): string | null {
  const existing = get().data.counts ?? [];
  const ids = new Set(existing.map((marker) => marker.id));
  const times = new Set(existing.map((marker) => marker.time));
  if (previous) times.delete(previous.time);
  const limit = end();
  const additions: CountMarker[] = [];
  for (const input of inputs) {
    const error = countError(input);
    if (error) return error;
    if (input.time > limit && input.time !== previous?.time)
      return tr("Choose a time within the timeline.");
    if (times.has(input.time))
      return tr("There is already a count at this time.");
    times.add(input.time);
    const id =
      previous?.id ?? crypto.getRandomValues(new Uint32Array(4)).join("-");
    if (!previous && ids.has(id)) return tr("Duplicate count ID. Try again.");
    ids.add(id);
    additions.push(normalizeCount({ ...input, id }));
  }
  const [updated] = additions;
  if (
    previous &&
    previous.time === updated.time &&
    previous.count === updated.count &&
    previous.note === updated.note
  )
    return null;

  edit((data) => {
    const counts = (data.counts ??= []);
    if (previous) counts.splice(existing.indexOf(previous), 1);
    for (const marker of additions) counts.push(marker);
    counts.sort((a, b) => a.time - b.time);
  }, "playhead");
  return null;
}

export function deleteCount(id: string): void {
  if (!get().data.counts?.some((marker) => marker.id === id)) return;
  edit((data) => {
    data.counts = data.counts?.filter((marker) => marker.id !== id);
    if (!data.counts?.length) delete data.counts;
  }, "playhead");
}
