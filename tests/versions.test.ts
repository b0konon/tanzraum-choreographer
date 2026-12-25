import "fake-indexeddb/auto";
import Dexie from "dexie";
import { unzipSync } from "fflate";
import { expect, onTestFinished, test } from "vitest";
import { sample } from "../src/model";
import { createLibrary, projectFiles } from "../src/storage";

function fixture() {
  const name = "versions-" + crypto.randomUUID();
  const db = createLibrary(name);
  const other = createLibrary(name);
  onTestFinished(async () => {
    db.close();
    other.close();
    await Dexie.delete(name);
  });
  return { name, db, other };
}

test("v2 upgrade keeps projects, crews, preferences and audio", async () => {
  const { name, db } = fixture();
  const legacy = new Dexie(name);
  legacy.version(2).stores({
    projects: "++id,updated",
    tracks: "",
    preferences: "",
    crews: "++id,updated",
  });
  const data = sample();
  const active = { id: 1, data, revision: 3, updated: 1, music: "song.wav" };
  const newer = { ...active, id: 2, updated: 2, music: "" };
  const crew = { id: 1, name: "Cast", dancers: data.dancers, updated: 3 };
  try {
    await legacy.table("projects").bulkAdd([active, newer]);
    await legacy.table("tracks").put(new File(["audio"], active.music), 1);
    await legacy.table("preferences").put(1, "active");
    await legacy.table("crews").add(crew);
  } finally {
    legacy.close();
  }
  expect(await db.listVersions(1)).toEqual([]);
  expect(await db.listCrews()).toEqual([crew]);
  expect(await db.list()).toEqual([newer, active].map((row) => ({ ...row, versionIds: [] })));
  const { track, ...row } = await db.initialize(sample());
  expect(row).toEqual(active);
  expect(await track?.text()).toBe("audio");
  const version = await db.saveVersion(1, 3, "Legacy");
  expect(await db.listVersions(1)).toEqual([version]);
});

test("restores independent active copies of saved choreography and music", async () => {
  const { db, other } = fixture();
  const data = sample();
  const expected = structuredClone(data);
  const track = new File(["original"], "song.wav", { type: "audio/wav" });
  const { id } = await db.create({ data, track });
  data.forms[0].note = "Unsaved";
  const first = await db.saveVersion(id, 1, "  Opening  ");
  expect(first).toEqual({
    id: expect.any(Number),
    projectId: id,
    name: "Opening",
    created: expect.any(Number),
    dancers: expected.dancers.length,
    formations: expected.forms.length,
    music: track.name,
  });
  await db.save(id, 1, { data, track: null }, true);
  const second = await db.saveVersion(id, 2, "x".repeat(80));
  db.close();
  expect(await other.listVersions(id)).toEqual([second, first]);
  const copy = await other.restoreVersion(id, first.id);
  expect(copy.id).not.toBe(id);
  expect(copy.revision).toBe(1);
  expect(copy.data.title).not.toBe(expected.title);
  expect(copy.data).toEqual({ ...expected, title: copy.data.title });
  expect(copy.track?.name).toBe(track.name);
  expect(copy.track?.type).toBe(track.type);
  expect(await copy.track?.text()).toBe("original");
  expect((await other.initialize(sample())).id).toBe(copy.id);
  expect(await other.listVersions(copy.id)).toEqual([]);
  copy.data.forms[0].note = "Changed copy";
  await other.save(copy.id, 1, copy, false);
  const again = await other.restoreVersion(id, first.id);
  expect(again.data.title).not.toBe(copy.data.title);
  expect(again.data.forms).toEqual(expected.forms);
  expect((await other.restoreVersion(id, second.id)).track).toBeNull();
  const original = await other.open(id);
  expect(original).toMatchObject({ data, revision: 2, track: null });
  const file = await projectFiles.save(original);
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  expect(Object.keys(entries).sort()).toEqual(["choreography.json", "manifest.json"]);
  expect((await projectFiles.open(file)).data).toEqual(data);
});

test("rejects stale revisions and invalid names without saving history", async () => {
  const { db, other } = fixture();
  const project = await db.initialize(sample());
  const { id } = project;
  for (const name of ["  ", "x".repeat(81)]) {
    await expect(db.saveVersion(id, 1, name)).rejects.toThrow(/version name/);
  }
  await other.save(id, 1, project, false);
  await expect(db.saveVersion(id, 1, "Stale")).rejects.toThrow(/another tab/);
  expect(await db.listVersions(id)).toEqual([]);
});

test("guards ownership and rolls back history deletion with project deletion", async () => {
  const { db, name } = fixture();
  const a = await db.initialize(sample());
  const b = await db.duplicate(a.id);
  const first = await db.saveVersion(a.id, 1, "First");
  const second = await db.saveVersion(a.id, 1, "Second");
  const kept = await db.saveVersion(b.id, 1, "Kept");
  await expect(db.deleteVersion(b.id, first.id)).rejects.toThrow();
  await expect(db.restoreVersion(b.id, first.id)).rejects.toThrow();
  expect((await db.initialize(sample())).id).toBe(b.id);
  expect(await db.list()).toHaveLength(2);
  const listed = async () => (await db.list()).find((row) => row.id === a.id)!;
  await expect(db.remove(await listed(), 999)).rejects.toThrow();
  expect(await db.listVersions(a.id)).toEqual([second, first]);
  await db.deleteVersion(a.id, first.id);
  await expect(db.restoreVersion(a.id, first.id)).rejects.toThrow();
  expect(await db.listVersions(a.id)).toEqual([second]);
  await db.remove(await listed(), b.id);
  expect(await db.listVersions(a.id)).toEqual([]);
  expect(await db.listVersions(b.id)).toEqual([kept]);
  await expect(db.restoreVersion(a.id, second.id)).rejects.toThrow();
  const raw = new Dexie(name);
  try {
    await raw.open();
    expect(await raw.table("snapshots").toCollection().primaryKeys()).toEqual([kept.id]);
  } finally {
    raw.close();
  }
});

test("a stale deletion cannot discard another tab's edits, music or versions", async () => {
  const { db, other } = fixture();
  const { id } = await db.create({ data: sample() });
  const current = await db.create({ data: sample() });
  const listed = async () => (await db.list()).find((row) => row.id === id)!;
  const beforeEdit = await listed();
  const data = { ...sample(), title: "Revised" };
  const track = new File(["beat"], "song.mp3", { type: "audio/mpeg" });
  const revision = await other.save(id, beforeEdit.revision, { data, track }, true);
  await expect(db.remove(beforeEdit, current.id)).rejects.toThrow("changed");
  expect((await db.open(id)).data.title).toBe("Revised");

  const beforeVersion = await listed();
  const first = await other.saveVersion(id, revision, "First");
  await expect(db.remove(beforeVersion, current.id)).rejects.toThrow("changed");
  const beforeReplacement = await listed();
  await other.deleteVersion(id, first.id);
  const second = await other.saveVersion(id, revision, "Second");
  await expect(db.remove(beforeReplacement, current.id)).rejects.toThrow("changed");
  expect(await db.listVersions(id)).toEqual([second]);
  expect(await (await db.open(id)).track?.text()).toBe("beat");
  expect(await (await db.restoreVersion(id, second.id)).track?.text()).toBe("beat");

  const fresh = await listed();
  await other.remove(fresh, current.id);
  await expect(db.remove(fresh, current.id)).rejects.toThrow("changed");
  expect(await db.listVersions(id)).toEqual([]);
});
