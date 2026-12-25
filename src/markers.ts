import { tr } from "./i18n";
import { edit, end, get, seek, set } from "./editor";
import { markerError, type SongMarker } from "./model";

function findMarker(id: string) {
  return get().data.markers?.find((marker) => marker.id === id);
}

export function saveMarker(
  input: Omit<SongMarker, "id"> & { id?: string },
): string | null {
  const error = markerError(input);
  if (error) return error;
  const { id, start, end: stop } = input;
  const existing = get().data.markers ?? [];
  const index = existing.findIndex((marker) => marker.id === id);
  const previous = existing[index];
  if (id !== undefined && !previous) return tr("This marker no longer exists.");
  const limit = end();
  if (
    (start > limit && start !== previous?.start) ||
    (stop !== undefined && stop > limit && stop !== previous?.end)
  )
    return tr("Choose a time within the timeline.");

  const marker: SongMarker = {
    id: id ?? crypto.getRandomValues(new Uint32Array(4)).join("-"),
    name: input.name.trim(),
    start,
  };
  if (stop !== undefined) marker.end = stop;
  if (
    previous &&
    previous.name === marker.name &&
    previous.start === start &&
    previous.end === stop
  )
    return null;

  edit((data) => {
    const markers = (data.markers ??= []);
    if (previous) markers[index] = marker;
    else markers.push(marker);
    markers.sort((a, b) => a.start - b.start);
  }, "playhead");
  return null;
}

export function deleteMarker(id: string): void {
  if (!findMarker(id)) return;
  edit((data) => {
    data.markers = data.markers?.filter((marker) => marker.id !== id);
    if (!data.markers?.length) delete data.markers;
  }, "playhead");
}

export function jumpMarker(id: string): void {
  const marker = findMarker(id);
  if (!marker || marker.start > end()) return;
  set({ playing: false, loop: false, rangeLoop: false });
  seek(marker.start);
}

export function loopMarker(id: string): void {
  const marker = findMarker(id);
  if (marker?.end === undefined || marker.end > end()) return;
  set({
    playing: false,
    loop: false,
    rangeLoop: true,
    loopA: marker.start,
    loopB: marker.end,
  });
  seek(marker.start);
}
