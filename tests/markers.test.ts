import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  edit,
  get,
  historyStep,
  init,
  listProjects,
  seek,
  set,
} from "../src/editor";
import {
  deleteMarker,
  jumpMarker,
  loopMarker,
  saveMarker,
} from "../src/markers";
import { sample } from "../src/model";
import { togglePlay } from "../src/rehearsal";
import { library, projectFiles, validateRoutine } from "../src/storage";

beforeEach(async () => {
  await library.create({ data: sample() });
  await init();
});

afterEach(async () => {
  await listProjects();
});

test("overlapping sections and bookmarks keep IDs, precision and playhead through history", async () => {
  seek(18.123456);
  expect(
    saveMarker({ name: "  Verse  ", start: 8.123456, end: 17 }),
  ).toBeNull();
  const verse = get().data.markers![0];
  expect(verse.name).toBe("Verse");
  saveMarker({ name: "Cue", start: 9 });
  saveMarker({ name: "Intro", start: 0, end: 10 });
  const markers = get().data.markers!;
  expect(markers.map((m) => m.name)).toEqual(["Intro", "Verse", "Cue"]);
  expect(new Set(markers.map((m) => m.id)).size).toBe(3);
  expect(saveMarker({ id: verse.id, name: "New cue", start: 12 })).toBeNull();
  expect(get().data.markers![2]).toEqual({
    id: verse.id,
    name: "New cue",
    start: 12,
  });
  deleteMarker(verse.id);
  historyStep();
  historyStep();
  expect(get().data.markers).toEqual(markers);
  historyStep(true);
  historyStep(true);
  expect(get()).toMatchObject({ time: 18.123456, index: 2 });
  expect(get().data.markers).toEqual([markers[0], markers[2]]);
  const saved = await listProjects();
  expect(saved[0].data.markers).toEqual(get().data.markers);
});

test("invalid or stale edits leave history untouched, including at the timeline limit", () => {
  for (const input of [
    { name: "  ", start: 0 },
    { name: "x".repeat(81), start: 0 },
    { name: "Cue", start: -1 },
    { name: "Cue", start: NaN },
    { name: "Cue", start: 48.01 },
    { name: "Cue", start: 0.2, end: 0.29999 },
    { name: "Cue", start: 1, end: Infinity },
    { name: "Cue", start: 1, end: 49 },
    { name: "Gone", start: 1, id: "missing" },
  ])
    expect(saveMarker(input)).toBeTruthy();
  deleteMarker("missing");
  expect(get().past).toHaveLength(0);
  expect(saveMarker({ name: "x".repeat(80), start: 0.2, end: 0.3 })).toBeNull();
  expect(saveMarker({ name: "Finish", start: 48 })).toBeNull();
  set({ duration: 60 });
  expect(saveMarker({ name: "Outro", start: 49, end: 60 })).toBeNull();
});

test("loop and jump pause playback and switch loop modes without editing", () => {
  saveMarker({ name: "Verse", start: 10.12345, end: 20.67891 });
  saveMarker({ name: "Cue", start: 24 });
  const [verse, cue] = get().data.markers!;
  set({ loop: true, playing: true });
  loopMarker(cue.id);
  expect(get().playing).toBe(true);
  loopMarker(verse.id);
  expect(get()).toMatchObject({
    playing: false,
    loop: false,
    rangeLoop: true,
    time: verse.start,
    loopA: verse.start,
    loopB: verse.end,
    index: 1,
  });
  togglePlay();
  jumpMarker(cue.id);
  expect(get()).toMatchObject({
    playing: false,
    loop: false,
    rangeLoop: false,
    time: 24,
    index: 3,
  });
  expect(get().past).toHaveLength(2);
});

test("shortening preserves absolute times, guards inaccessible actions and permits export", async () => {
  saveMarker({ name: "Final", start: 38, end: 48 });
  saveMarker({ name: "Cue", start: 42 });
  const markers = get().data.markers!;
  edit((data) => {
    data.forms.shift();
  });
  expect(get().data.markers).toEqual(markers);
  set({ playing: true });
  loopMarker(markers[0].id);
  jumpMarker(markers[1].id);
  expect(get()).toMatchObject({ time: 0, playing: true, rangeLoop: false });
  jumpMarker(markers[0].id);
  expect(get().time).toBe(38);
  const file = await projectFiles.save({ data: get().data });
  expect((await projectFiles.open(file)).data.markers).toEqual(markers);
  historyStep();
  loopMarker(markers[0].id);
  expect(get().loopB).toBe(48);
});

test("imports normalize markers, reject invalid records and accept legacy files", async () => {
  const cue = { id: "one", name: " Cue ", start: 1 };
  for (const markers of [
    null,
    {},
    [null],
    [cue, cue],
    [{ ...cue, id: " " }],
    [{ ...cue, name: 1 }],
    [{ ...cue, start: -1 }],
    [{ ...cue, end: null }],
    [{ ...cue, end: 1.01 }],
  ]) {
    expect(() =>
      validateRoutine({ ...sample(), markers } as ReturnType<typeof sample>),
    ).toThrow();
  }
  const open = (data: unknown) =>
    projectFiles.open(new Blob([JSON.stringify(data)]));
  expect((await open(sample())).data).toEqual(sample());
  const first = { id: "two", name: "Intro", start: 0 };
  expect(
    (await open({ ...sample(), markers: [cue, first] })).data.markers,
  ).toEqual([first, { ...cue, name: "Cue" }]);
});
