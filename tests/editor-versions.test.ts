import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  activeId,
  changeTrack,
  deleteProject,
  deleteVersion,
  historyStep,
  seek,
  edit,
  get,
  init,
  listProjects,
  listVersions,
  restoreVersion,
  saveVersion,
  switchProject,
} from "../src/editor";
import { copyRange } from "../src/formationRanges";
import { library } from "../src/storage";
import { sample } from "../src/model";

const rename = (title: string) =>
  edit((draft) => {
    draft.title = title;
  });
const stored = async (id: number) =>
  (await listProjects()).find((row) => row.id === id)!.data;
function gate() {
  let release!: () => void;
  const opened = new Promise<void>((resolve) => (release = resolve));
  return { opened, release };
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

test("a version captures queued edits and music, but nothing changed after the call", async () => {
  const id = activeId()!;
  rename("Before");
  changeTrack(new File(["beat"], "song.mp3", { type: "audio/mpeg" }));
  const saving = saveVersion("  Draft  ");
  rename("After");
  const version = await saving;
  expect(version).toMatchObject({ projectId: id, name: "Draft", music: "song.mp3" });
  expect(await listVersions()).toEqual([version]);
  expect((await stored(id)).title).toBe("After");
  expect(get().status).toBe("Saved locally");

  await restoreVersion(version.id);
  expect(activeId()).not.toBe(id);
  expect(get().data.title).toMatch(/^Before/);
  expect(await get().track!.text()).toBe("beat");
  expect(get()).toMatchObject({ busy: false, past: [], future: [] });
  expect((await stored(id)).title).toBe("After");
  expect(await listVersions()).toEqual([]);
  expect(alert).not.toHaveBeenCalled();
});

test("restoring stores pending edits in the original project first", async () => {
  const id = activeId()!;
  const { id: version } = await saveVersion("Draft");
  rename("Latest");
  await restoreVersion(version);
  expect((await stored(id)).title).toBe("Latest");
  rename("Edited copy");
  expect((await stored(activeId()!)).title).toBe("Edited copy");
  expect((await stored(id)).title).toBe("Latest");
});

test("a failed autosave blocks saving and restoring until the edits are stored", async () => {
  const id = activeId()!;
  const { id: version } = await saveVersion("Draft");
  vi.spyOn(library, "save").mockRejectedValueOnce(Error("Disk full"));
  const save = vi.spyOn(library, "saveVersion");
  const restore = vi.spyOn(library, "restoreVersion");
  rename("Unsaved");
  await expect(saveVersion("Newer")).rejects.toThrow("unsaved edits");
  await expect(restoreVersion(version)).rejects.toThrow("unsaved edits");
  expect(save).not.toHaveBeenCalled();
  expect(restore).not.toHaveBeenCalled();
  expect(activeId()).toBe(id);
  expect(get()).toMatchObject({ busy: false, status: "Export to save" });
  expect(get().data.title).toBe("Unsaved");

  rename("Stored");
  await saveVersion("Newer");
  expect((await listVersions()).map(({ name }) => name)).toContain("Newer");
});

test("storage failures reject without an alert and leave the editor usable", async () => {
  const id = activeId()!;
  rename("Current");
  await expect(saveVersion(" ")).rejects.toThrow();
  await expect(restoreVersion(987654)).rejects.toThrow("no longer exists");
  await expect(deleteVersion(987654)).rejects.toThrow("no longer exists");
  expect(alert).not.toHaveBeenCalled();
  expect(activeId()).toBe(id);
  expect(get().busy).toBe(false);
  rename("Still saving");
  expect((await stored(id)).title).toBe("Still saving");
});

test("a conflicting edit from another tab prevents saving a version", async () => {
  const id = activeId()!;
  const row = (await listProjects()).find((project) => project.id === id)!;
  await library.save(id, row.revision, { data: row.data, track: null }, false);
  await expect(saveVersion("Stale")).rejects.toThrow("another tab");
  expect(await listVersions()).toEqual([]);
});

test("changes wait while another project opens", async () => {
  const id = activeId()!;
  const { id: version } = await saveVersion("Draft");
  const { opened, release } = gate();
  const switching = switchProject(async () => {
    await opened;
    return library.create({ data: sample() });
  });
  await expect(saveVersion("Late")).rejects.toThrow("Wait");
  await expect(restoreVersion(version)).rejects.toThrow("Wait");
  await expect(deleteVersion(version)).rejects.toThrow("Wait");
  release();
  await switching;
  expect(activeId()).not.toBe(id);
  expect(await library.listVersions(id)).toHaveLength(1);
});

test("a project opened while a version is saving waits for it", async () => {
  const id = activeId()!;
  const { opened, release } = gate();
  const original = library.saveVersion;
  vi.spyOn(library, "saveVersion").mockImplementation(((...args) =>
    opened.then(() => original(...args))) as typeof original);
  const saving = saveVersion("Draft");
  const switching = switchProject(() => library.create({ data: sample() }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(activeId()).toBe(id);
  release();
  expect((await saving).projectId).toBe(id);
  await switching;
  expect(activeId()).not.toBe(id);
});

test("a slow list never returns the versions of a project that was closed", async () => {
  await saveVersion("Old project");
  const { opened, release } = gate();
  const original = library.listVersions;
  vi.spyOn(library, "listVersions").mockImplementationOnce(((projectId) =>
    opened.then(() => original(projectId))) as typeof original);
  const listing = listVersions();
  await switchProject(() => library.create({ data: sample() }));
  const current = await saveVersion("New project");
  release();
  expect(await listing).toEqual([current]);
});

test("deleting a version keeps the project and its other versions", async () => {
  const first = await saveVersion("First");
  const second = await saveVersion("Second");
  await deleteVersion(first.id);
  expect(await listVersions()).toEqual([second]);
  expect(get().data).toEqual(await stored(activeId()!));
});

test("deleting another project keeps a pending cut, playhead and undo history", async () => {
  const id = activeId()!;
  const other = await library.create({ data: sample() });
  const row = (await listProjects()).find((entry) => entry.id === other.id)!;
  const original = get().data;
  expect(copyRange(1, 2, true)).toBeNull();
  seek(1.25);
  const cut = get();
  await deleteProject(row);
  expect(activeId()).toBe(id);
  expect(get().data).toBe(cut.data);
  expect(get().time).toBe(1.25);
  expect(get().rangeClipboard).toBe(cut.rangeClipboard);
  expect(get().past).toBe(cut.past);
  expect((await library.open(id)).data).toEqual(cut.data);
  await expect(library.open(other.id)).rejects.toThrow();
  historyStep();
  expect(get().data).toEqual(original);
  expect(await stored(id)).toEqual(original);
});

test("deleting the active project still resets the editor for its replacement", async () => {
  const id = activeId()!;
  await library.create({ data: sample() });
  expect(copyRange(1, 2, true)).toBeNull();
  seek(1.25);
  const row = (await listProjects()).find((entry) => entry.id === id)!;
  await deleteProject(row);
  expect(activeId()).not.toBe(id);
  expect(get()).toMatchObject({ rangeClipboard: null, time: 0, past: [] });
  await expect(library.open(id)).rejects.toThrow();
});

test("failed queued saves block deletion and leave the unsaved editor intact", async () => {
  const other = await library.create({ data: sample() });
  const row = (await listProjects()).find((entry) => entry.id === other.id)!;
  vi.spyOn(library, "save").mockRejectedValueOnce(Error("Disk full"));
  rename("Unsaved");
  await expect(deleteProject(row)).rejects.toThrow("unsaved edits");
  expect(get().data.title).toBe("Unsaved");
  expect(get().busy).toBe(false);
  expect((await library.open(other.id)).id).toBe(other.id);
  rename("Recovered");
  await listProjects();
});
