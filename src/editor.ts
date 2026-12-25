import { create } from "zustand";
import { sample, type Formation, type Routine, type Loaded } from "./model";
import {
  library,
  validateRoutine,
  type ListedProject,
  type VersionInfo,
} from "./storage";

export type Panel =
  | "project"
  | "newProject"
  | "rename"
  | "export"
  | "music"
  | "quality"
  | "dimensions"
  | "suggest"
  | "cast"
  | "castVariation"
  | "edit"
  | "add"
  | number
  | null;
type Snapshot = { data: Routine; index: number };
type HistoryEntry = Snapshot & { time?: number };
type State = Snapshot & {
  rangeClipboard: Formation[] | null;
  past: HistoryEntry[];
  future: HistoryEntry[];
  track: File | null;
  status: string;
  panel: Panel;
  paths: boolean;
  highlight: number[];
  time: number;
  playing: boolean;
  loop: boolean;
  loopA: number | null;
  loopB: number | null;
  rangeLoop: boolean;
  speed: number;
  duration: number;
  peaks: number[];
  busy: boolean;
};
const initialLoops = { loop: false, loopA: null, loopB: null, rangeLoop: false };
export const useEditor = create<State>(() => ({
  data: sample(),
  rangeClipboard: null,
  index: 0,
  past: [],
  future: [],
  track: null,
  status: "Opening…",
  panel: null,
  paths: false,
  highlight: [],
  time: 0,
  playing: false,
  ...initialLoops,
  speed: 1,
  duration: 0,
  peaks: [],
  busy: true,
}));
export const { setState: set, getState: get } = useEditor;
export const start = (i: number, data = get().data) =>
  data.forms.slice(0, i).reduce((a, f) => a + f.duration, 0);
const rangeEnd = (data: Routine) =>
  Math.max(start(data.forms.length, data), get().duration);
export const end = () => rangeEnd(get().data);
// Edits, history and media metadata can shorten the playable timeline.
useEditor.subscribe((state, previous) => {
  if (state.data === previous.data && state.duration === previous.duration) return;
  const { loopA, loopB } = state;
  const total = end();
  if (state.time > total) seek(total);
  if (loopA === null) return;
  if (loopA > total) set({ loopA: null, loopB: null, rangeLoop: false });
  else if (loopB !== null && loopB > total) set({ loopB: null, rangeLoop: false });
});
export const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
export const clock = (t: number) =>
  [Math.floor(t / 60), Math.floor(t % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
export function fineClock(time: number, digits = 1) {
  const scale = 10 ** digits,
    units = Math.floor(time * scale + 1e-6),
    fraction = String(units % scale).padStart(digits, "0");
  return clock(Math.floor(units / scale)) + (digits ? "." + fraction : "");
}
function position(data: Routine, t: number) {
  const time = clamp(t, 0, rangeEnd(data));
  let index = 0,
    edge = data.forms[0].duration;
  while (index < data.forms.length - 1 && time >= edge - 1e-8)
    edge += data.forms[++index].duration;
  return { time, index };
}
export function seek(t: number) {
  set(position(get().data, t));
}
export function select(i: number) {
  set({ playing: false });
  seek(start(clamp(i, 0, get().data.forms.length - 1)));
}
export function open(panel: Panel) {
  set({ panel, playing: false });
}
let active: Loaded | undefined,
  pending = Promise.resolve(),
  failed = false;
export const activeId = () => active?.id;
function save() {
  const target = active,
    { data, track } = get();
  set({ status: "Saving…" });
  pending = pending.then(async () => {
    try {
      if (!target) throw Error("Local storage unavailable");
      target.revision = await library.save(
        target.id,
        target.revision,
        { data, track },
        target.track !== track,
      );
      target.track = track;
      failed = false;
      if (data === get().data && track === get().track)
        set({ status: "Saved locally" });
    } catch (error) {
      set({ status: "Export to save" });
      if (!failed)
        alert(
          (error instanceof Error ? error.message : "Save failed") +
            ". Export a backup before leaving.",
        );
      failed = true;
    }
  });
}
function snapshot(time?: number): HistoryEntry {
  const { data, index } = get();
  return { data, index, time };
}
function apply(
  { data, index, time }: HistoryEntry,
  past: HistoryEntry[],
  future: HistoryEntry[],
) {
  set({
    data,
    ...(time === undefined
      ? { index, time: start(index, data) }
      : position(data, time)),
    past,
    future,
    playing: false,
    panel: null,
    highlight: [],
  });
  save();
}
export function edit(
  change: (draft: Routine, i: number) => void,
  index: number | "playhead" = get().index,
) {
  const old = snapshot(index === "playhead" ? get().time : undefined),
    { background, ...routine } = old.data,
    data: Routine = structuredClone(routine);
  // Copy the flat settings but share the immutable image string across edits.
  if (background) data.background = { ...background };
  // A duplicate inherits the outgoing move. Changed destinations start
  // with straight paths and full travel for everyone.
  const destinations = new Map(
    data.forms.map((form, i) => [form, data.forms[i + 1]]),
  );
  change(data, old.index);
  data.forms.forEach((form, i) => {
    if (destinations.has(form) && destinations.get(form) !== data.forms[i + 1]) {
      delete form.controls;
      delete form.timings;
    }
  });
  apply(
    index === "playhead"
      ? { ...old, data }
      : { data, index: clamp(index, 0, data.forms.length - 1) },
    [...get().past.slice(-79), old],
    [],
  );
}
export function historyStep(redo = false) {
  const { past, future } = get(),
    source = redo ? future : past;
  const target = source[source.length - 1];
  if (!target) return;
  // Only boundary edits carry the absolute playhead in both directions.
  const current = snapshot(target.time);
  apply(
    target,
    redo ? [...past, current] : past.slice(0, -1),
    redo ? future.slice(0, -1) : [...future, current],
  );
}
export function changeTrack(track: File | null) {
  set({
    track,
    ...initialLoops,
    panel: null,
    playing: false,
    index: 0,
    time: 0,
    duration: 0,
    peaks: [],
  });
  save();
}
async function runProjectOperation(operation: () => Promise<void>) {
  set({ busy: true });
  try {
    await pending;
    if (failed)
      throw Error("Export your unsaved edits before reloading the library.");
    await operation();
  } finally {
    set({ busy: false });
  }
}
function replaceProject(operation: () => Promise<Loaded>) {
  return runProjectOperation(async () => activate(await operation()));
}
export async function deleteProject(row: ListedProject) {
  const current = requireIdle();
  await runProjectOperation(async () => {
    const next = await library.remove(row, current.id);
    if (row.id === current.id) activate(next);
    else open(null);
  });
}
export async function switchProject(operation: () => Promise<Loaded>) {
  if (get().busy) return;
  try {
    await replaceProject(operation);
  } catch (error) {
    alert(error instanceof Error ? error.message : "Cannot open project");
  }
}
function activate(row: Loaded) {
  active = row;
  set({
    data: row.data,
    rangeClipboard: null,
    track: row.track,
    duration: 0,
    peaks: [],
    ...initialLoops,
    index: 0,
    time: 0,
    past: [],
    future: [],
    highlight: [],
    panel: null,
    playing: false,
    status: "Saved locally",
  });
}
export async function init() {
  let initial = sample();
  try {
    const legacy = localStorage.getItem("tanzraum-v1");
    if (legacy) initial = validateRoutine(JSON.parse(legacy));
  } catch {}
  try {
    activate(await library.initialize(initial));
  } catch {
    failed = true;
    set({ data: initial, status: "Export to save" });
    alert("Local storage unavailable. Export before leaving.");
  } finally {
    set({ busy: false });
  }
}
export async function listProjects() {
  await pending;
  return library.list();
}

// Saved versions belong to the open project. Failures reject so the dialog can
// show them in place.
function requireActive() {
  if (!active) throw Error("Local storage unavailable.");
  return active;
}
function requireIdle() {
  if (get().busy)
    throw Error("Wait for the current project to finish opening.");
  return requireActive();
}
export async function listVersions(): Promise<VersionInfo[]> {
  for (;;) {
    const target = requireActive();
    await pending;
    const versions = await library.listVersions(target.id);
    // Never hand back another project's list if one was opened meanwhile.
    if (target === active) return versions;
  }
}
export async function saveVersion(name: string): Promise<VersionInfo> {
  const target = requireIdle();
  // Taking a place in the save queue captures every edit made so far and none
  // made later, and reads the revision only after earlier saves have raised it.
  const saved = pending.then(() => {
    if (failed)
      throw Error("Export your unsaved edits before saving a version.");
    return library.saveVersion(target.id, target.revision, name);
  });
  pending = saved.then(
    () => {},
    () => {},
  );
  return saved;
}
export async function deleteVersion(id: number): Promise<void> {
  await library.deleteVersion(requireIdle().id, id);
}
export async function restoreVersion(id: number): Promise<void> {
  const target = requireIdle();
  await replaceProject(() => library.restoreVersion(target.id, id));
}
