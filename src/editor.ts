import { language, tr } from "./i18n";
import { create } from "zustand";
import { example } from "./example";
import type { Formation, Loaded, Project, Routine } from "./model";
import {
  library,
  validateRoutine,
  type ListedProject,
  type VersionInfo,
} from "./storage";

export type Panel =
  | "welcome"
  | "project"
  | "newProject"
  | "rename"
  | "export"
  | "music"
  | "quality"
  | "dimensions"
  | "transition"
  | "suggest"
  | "cast"
  | "names"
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
  status: "Opening…" | "Saving…" | "Saved locally" | "Export to save";
  unsaved: boolean;
  saveError: string | null;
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
const initialLoops = {
  loop: false,
  loopA: null,
  loopB: null,
  rangeLoop: false,
};
export const useEditor = create<State>(() => ({
  data: example(),
  rangeClipboard: null,
  index: 0,
  past: [],
  future: [],
  track: null,
  status: "Opening…",
  unsaved: false,
  saveError: null,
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
  if (state.data === previous.data && state.duration === previous.duration)
    return;
  const { loopA, loopB } = state;
  const total = end();
  if (state.time > total) seek(total);
  if (loopA === null) return;
  if (loopA > total) set({ loopA: null, loopB: null, rangeLoop: false });
  else if (loopB !== null && loopB > total)
    set({ loopB: null, rangeLoop: false });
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
  return (
    clock(Math.floor(units / scale)) +
    (digits ? (language === "de" ? "," : ".") + fraction : "")
  );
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
  generation = 0,
  storedGeneration = 0,
  copying = false;
export const activeId = () => active?.id;

export function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (!get().unsaved) return;
  event.preventDefault();
  event.returnValue = true;
}

function saveFailure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  set({
    unsaved: true,
    status: "Export to save",
    saveError:
      message ===
        tr(
          "This project changed in another tab. Export a copy before reloading.",
        ) || message.includes("another tab")
        ? tr("This project changed in another tab.")
        : message || tr("Local save failed."),
  });
}

function save() {
  const target = active,
    ticket = ++generation,
    { data, track } = get();
  set({ unsaved: true, status: "Saving…" });
  // Recovery takes its snapshot after draining the queue and checks again
  // after creation. Never send intervening edits to the conflicted project.
  if (copying) return;
  pending = pending.then(async () => {
    try {
      if (!target) throw Error(tr("Local storage unavailable"));
      target.revision = await library.save(
        target.id,
        target.revision,
        { data, track },
        target.track !== track,
      );
      target.track = track;
      storedGeneration = ticket;
      // Undo can reuse the same data and track while later writes still wait.
      if (target === active && ticket === generation)
        set({ status: "Saved locally", unsaved: false, saveError: null });
    } catch (error) {
      if (target === active) saveFailure(error);
    }
  });
}

export async function saveAsCopy() {
  if (get().busy || !get().saveError) return;
  copying = true;
  set({ busy: true, playing: false });
  try {
    await pending;
    if (!get().unsaved) return;
    const { data, track } = get(),
      ticket = generation,
      title =
        data.title.slice(0, 44 - tr("copy").length).trimEnd() +
        " " +
        tr("copy");
    const copy = await library.create({ data: { ...data, title }, track });
    // Keep history, selection and playback position. A late rename wins.
    active = copy;
    storedGeneration = ticket;
    const latest = get().data;
    const current = latest.title === data.title ? { ...latest, title } : latest;
    copying = false;
    if (ticket === generation) {
      set({
        data: current,
        status: "Saved locally",
        unsaved: false,
        saveError: null,
      });
    } else {
      set({ data: current });
      save();
      await pending;
    }
  } catch (error) {
    saveFailure(error);
  } finally {
    copying = false;
    set({ busy: false });
  }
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
    if (
      destinations.has(form) &&
      destinations.get(form) !== data.forms[i + 1]
    ) {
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
    if (get().unsaved)
      throw Error(
        tr("Save your unsaved edits as a copy before changing projects."),
      );
    await operation();
  } finally {
    set({ busy: false });
  }
}
function replaceProject(operation: () => Promise<Loaded>) {
  return runProjectOperation(async () => {
    const ticket = generation;
    const next = await operation();
    if (ticket !== generation)
      throw Error(
        tr("The project was edited while opening. Your edits are still here."),
      );
    activate(next);
  });
}
export async function deleteProject(row: ListedProject) {
  const current = requireIdle();
  await runProjectOperation(async () => {
    const ticket = generation;
    const next = await library.remove(row, current.id);
    if (ticket !== generation && row.id === current.id) {
      saveFailure(Error(tr("The original project was deleted.")));
      return;
    }
    if (row.id === current.id) activate(next);
    else open(null);
  });
}
function reportFailure(error: unknown) {
  alert(error instanceof Error ? error.message : tr("Cannot open project"));
}
/** Resolves to whether the other project is open now. */
export async function switchProject(operation: () => Promise<Loaded>) {
  if (get().busy) return false;
  try {
    await replaceProject(operation);
    return true;
  } catch (error) {
    reportFailure(error);
    return false;
  }
}
/**
 * Adds a project and opens it. Without storage it takes the place of the
 * example as long as nobody has changed that.
 */
export async function addProject(load: () => Promise<Project> | Project) {
  const { data, past, track, busy } = get();
  if (active || !data.example || past.length || track)
    return switchProject(async () => library.create(await load()));
  if (busy) return false;
  set({ busy: true });
  try {
    const project = await load();
    try {
      activate(await library.create(project));
    } catch {
      show(project.data, project.track ?? null);
      saveFailure(Error(tr("Local storage unavailable.")));
    }
    return true;
  } catch (error) {
    reportFailure(error);
    return false;
  } finally {
    set({ busy: false });
  }
}
function activate(row: Loaded) {
  active = row;
  storedGeneration = generation;
  show(row.data, row.track);
  set({ status: "Saved locally", unsaved: false, saveError: null });
}
/** Starts over with another routine. */
function show(data: Routine, track: File | null) {
  set({
    data,
    rangeClipboard: null,
    track,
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
  });
}
/** Opens the last project and says what it found. */
export async function init() {
  let initial = example(),
    legacy: string | null = null,
    created = false,
    stored = true;
  try {
    legacy = localStorage.getItem("tanzraum-v1");
    if (legacy) initial = validateRoutine(JSON.parse(legacy));
  } catch {}
  try {
    const { created: first, ...row } = await library.initialize(initial);
    created = !!first;
    activate(row);
  } catch {
    stored = false;
    active = undefined;
    set({ data: initial, track: null });
    saveFailure(Error(tr("Local storage unavailable.")));
  } finally {
    set({ busy: false });
  }
  return { created, stored, legacy: legacy !== null };
}
/** Waits for every edit made so far. False if any of them isn't stored. */
export async function flushEdits() {
  for (let last; last !== pending; ) await (last = pending);
  return !get().unsaved;
}
export async function listProjects() {
  await pending;
  return library.list();
}

// Saved versions belong to the open project. Failures reject so the dialog can
// show them in place.
function requireActive() {
  if (!active) throw Error(tr("Local storage unavailable."));
  return active;
}
function requireIdle() {
  if (get().busy)
    throw Error(tr("Wait for the current project to finish opening."));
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
  const ticket = generation;
  const saved = pending.then(() => {
    if (storedGeneration !== ticket)
      throw Error(
        tr("Save your unsaved edits as a copy before saving a version."),
      );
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
