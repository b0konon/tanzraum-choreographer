import "fake-indexeddb/auto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SaveRecovery } from "../src/SaveRecovery";
import Dexie from "dexie";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  activeId, changeTrack, edit, get, historyStep, init, listProjects,
  saveAsCopy, saveVersion, useEditor, switchProject, warnBeforeUnload,
} from "../src/editor";
import { library, projectFiles } from "../src/storage";
import { sample } from "../src/model";

function warned() {
  const preventDefault = vi.fn();
  const event = { preventDefault, returnValue: false };
  warnBeforeUnload(event as unknown as BeforeUnloadEvent);
  expect(event.returnValue).toBe(!!preventDefault.mock.calls.length);
  return event.returnValue;
}
function rename(title: string) {
  edit((draft) => { draft.title = title; });
}
function gate() {
  let release!: () => void;
  const wait = new Dexie.Promise<void>((resolve) => (release = resolve));
  return { wait, release };
}

beforeEach(async () => {
  vi.stubGlobal("alert", vi.fn());
  await library.create({ data: sample() });
  await init();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("only the final queued save clears the warning even when undo reuses a snapshot", async () => {
  expect(warned()).toBe(false);
  const started = gate(), blocked = gate(), original = library.save;
  vi.spyOn(library, "save").mockImplementationOnce(original)
    .mockImplementationOnce((...args) => {
      started.release();
      return blocked.wait.then(() => original(...args));
    });
  rename("One");
  rename("Two");
  historyStep();
  expect(warned()).toBe(true);
  await started.wait;
  expect(warned()).toBe(true);
  blocked.release();
  await listProjects();
  expect(warned()).toBe(false);
});

test("a stale tab recovers the latest edits and audio without touching the newer original", async () => {
  const id = activeId()!;
  const original = await library.open(id);
  await library.save(id, original.revision, {
    data: { ...original.data, title: "Other tab" },
    track: new File(["other"], "other.mp3"),
  }, true);
  rename("Mine");
  await listProjects();
  expect(get().saveError).toContain("another tab");
  expect(warned()).toBe(true);
  changeTrack(new File(["beat"], "song.mp3"));
  rename("Latest");
  expect(get().saveError).toBeTruthy();
  const past = get().past;
  await Promise.all([saveAsCopy(), saveAsCopy()]);
  const copy = activeId()!;
  expect(copy).not.toBe(id);
  expect(get().past).toBe(past);
  expect(get().saveError).toBeNull();
  expect(warned()).toBe(false);
  expect((await library.open(copy)).data.title).toBe("Latest copy");
  expect(await (await library.open(copy)).track!.text()).toBe("beat");
  rename("After recovery");
  await listProjects();
  expect((await library.open(copy)).data.title).toBe("After recovery");
  const other = await library.open(id);
  expect(other.data.title).toBe("Other tab");
  expect(await other.track!.text()).toBe("other");
});

test("edits during copy creation follow the copy and never save to the original", async () => {
  const id = activeId()!, started = gate(), blocked = gate();
  const save = vi.spyOn(library, "save").mockRejectedValueOnce(Error("Disk full"));
  rename("Draft");
  await listProjects();
  const create = library.create;
  vi.spyOn(library, "create").mockImplementationOnce((input) => {
    started.release();
    return blocked.wait.then(() => create(input));
  });
  const copying = saveAsCopy();
  await started.wait;
  rename("Late rename");
  changeTrack(new File(["late"], "late.mp3"));
  expect(warned()).toBe(true);
  blocked.release();
  await copying;
  expect(activeId()).not.toBe(id);
  expect(save.mock.calls.map(([target]) => target)).toEqual([id, activeId()]);
  const copy = await library.open(activeId()!);
  expect(copy.data.title).toBe("Late rename");
  expect(await copy.track!.text()).toBe("late");
  expect(warned()).toBe(false);
});

test("failed recovery preserves the live project for export and retry", async () => {
  const id = activeId()!;
  vi.spyOn(library, "save").mockRejectedValueOnce(Error("Disk full"));
  changeTrack(new File(["song"], "backup.mp3"));
  await listProjects();
  vi.spyOn(library, "create").mockRejectedValueOnce(Error("No space"));
  const before = get();
  await saveAsCopy();
  expect(activeId()).toBe(id);
  expect(get().data).toBe(before.data);
  expect(get().track).toBe(before.track);
  expect(get()).toMatchObject({ busy: false, saveError: "No space" });
  const exported = await projectFiles.open(await projectFiles.save(get()));
  expect(exported.data).toEqual(before.data);
  expect(await exported.track!.text()).toBe("song");
  expect(warned()).toBe(true);
  await saveAsCopy();
  expect(warned()).toBe(false);
});

test("a slow project switch cannot replace a late failed edit", async () => {
  const id = activeId()!, started = gate(), blocked = gate();
  const opening = switchProject(async () => {
    started.release();
    await blocked.wait;
    return library.create({ data: sample() });
  });
  await started.wait;
  vi.spyOn(library, "save").mockRejectedValueOnce(Error("Disk full"));
  rename("Keep me");
  await listProjects();
  blocked.release();
  await opening;
  expect(activeId()).toBe(id);
  expect(get().data.title).toBe("Keep me");
  expect(warned()).toBe(true);
});

test("a successful retry can be versioned even with a later edit queued", async () => {
  vi.spyOn(library, "save").mockRejectedValueOnce(Error("Disk full"));
  rename("Failed");
  await listProjects();
  rename("Retry");
  const version = saveVersion("Recovered");
  rename("Later");
  await expect(version).resolves.toMatchObject({ name: "Recovered" });
  await listProjects();
  expect(warned()).toBe(false);
});

test("failed startup still allows editing and recovery without an active ID", async () => {
  vi.spyOn(library, "initialize").mockRejectedValueOnce(Error("Unavailable"));
  await init();
  expect(activeId()).toBeUndefined();
  expect(warned()).toBe(true);
  rename("Offline");
  await saveAsCopy();
  expect((await library.open(activeId()!)).data.title).toBe("Offline copy");
  expect(warned()).toBe(false);
});

test("recovery actions stay visible during retries and disappear after success", async () => {
  const initial = useEditor.getInitialState();
  const previous = { ...initial };
  const render = () => {
    Object.assign(initial, get());
    return renderToStaticMarkup(createElement(SaveRecovery));
  };
  try {
    expect(render()).toBe("");
    vi.spyOn(library, "save").mockRejectedValueOnce(Error("Quota exceeded"));
    changeTrack(new File(["beat"], "song.mp3"));
    await listProjects();
    expect(render()).toContain('role="alert"');
    expect(render()).toContain("Quota exceeded");
    expect(render()).toContain("Include original file");
    rename("Retry");
    expect(render()).toContain("Save as copy");
    expect(render()).toContain(">Export</button>");
    await listProjects();
    expect(render()).toBe("");
  } finally {
    Object.assign(initial, previous);
  }
});
