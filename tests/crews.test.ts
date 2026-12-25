import "fake-indexeddb/auto";
import Dexie from "dexie";
import { expect, onTestFinished, test } from "vitest";
import { sample, type Routine } from "../src/model";
import { createLibrary } from "../src/storage";

function fixture() {
  const name = "crews-" + crypto.randomUUID();
  const db = createLibrary(name);
  const other = createLibrary(name);
  onTestFinished(async () => {
    db.close();
    other.close();
    await Dexie.delete(name);
  });
  return { name, db, other };
}

test("crews persist as independent ordered snapshots of names and colors", async () => {
  const { db, other } = fixture();
  const dancers = [
    { name: " Zoe ", color: "#AbC123", locked: true },
    { name: "Ana", color: "#123456", locked: false },
  ];
  const pending = db.saveCrew("  Cast  ", dancers);
  dancers.reverse();
  dancers[0].name = "Changed";
  const crew = await pending;
  const expected = [
    { name: "Zoe", color: "#AbC123" },
    { name: "Ana", color: "#123456" },
  ];
  expect(crew.name).toBe("Cast");
  expect(crew.dancers).toEqual(expected);
  crew.dancers[0].color = "#000000";
  db.close();
  const [saved] = await other.listCrews();
  expect(saved).toEqual({ ...crew, dancers: expected });
  saved.dancers.pop();
  expect((await other.listCrews())[0].dancers).toEqual(expected);
});

test("crew names are unique across connections and edits reject stale IDs", async () => {
  const { db, other } = fixture();
  const { dancers } = sample();
  const results = await Promise.allSettled([
    db.saveCrew("Cast", dancers),
    other.saveCrew(" CAST ", dancers),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const [first] = await db.listCrews();
  const second = await db.saveCrew("Other", dancers);
  await expect(db.saveCrew("cast", dancers, second.id)).rejects.toThrow(/already/);
  const edited = await db.saveCrew("Solo", dancers.slice(0, 1), first.id);
  expect(edited.id).toBe(first.id);
  expect(edited.dancers).toEqual([dancers[0]]);
  await other.deleteCrew(second.id);
  await expect(db.deleteCrew(second.id)).rejects.toThrow(/no longer/);
  await expect(db.saveCrew("New", dancers, second.id)).rejects.toThrow(/no longer/);
  expect(await db.listCrews()).toEqual([edited]);
  await db.deleteCrew(first.id);
  expect(await db.listCrews()).toEqual([]);
});

test("crew validation rejects malformed snapshots without overwriting data", async () => {
  const { db } = fixture();
  const dancer = { name: "A".repeat(80), color: "#ffffff" };
  const full = Array(60).fill(dancer);
  const crew = await db.saveCrew(dancer.name, full);
  for (const name of [" ", "x".repeat(81)]) {
    await expect(db.saveCrew(name, full, crew.id)).rejects.toThrow(/crew name/);
    await expect(db.saveCrew("Cast", [{ ...dancer, name }], crew.id))
      .rejects.toThrow(/dancer name/);
  }
  for (const dancers of [[], [...full, dancer], Array(2), [null], null]) {
    await expect(
      db.saveCrew("Cast", dancers as Routine["dancers"], crew.id),
    ).rejects.toThrow(/dancer/);
  }
  for (const color of ["#abc", "#abcdef00", "#00000z", "abcdef"]) {
    await expect(db.saveCrew("Cast", [{ ...dancer, color }], crew.id))
      .rejects.toThrow(/color/);
  }
  expect(await db.listCrews()).toEqual([crew]);
});

test("upgrading v1 and changing crews preserves projects, active ID and audio", async () => {
  const { name, db, other } = fixture();
  const legacy = new Dexie(name);
  legacy.version(1).stores({
    projects: "++id,updated",
    tracks: "",
    preferences: "",
  });
  const active = {
    id: 1,
    data: sample(),
    revision: 3,
    updated: 10,
    music: "song.wav",
  };
  const next = { ...active, id: 2, updated: 20, music: "" };
  try {
    await legacy.table("projects").bulkAdd([active, next]);
    await legacy.table("tracks").put(new File(["audio"], active.music), 1);
    await legacy.table("preferences").put(1, "active");
  } finally {
    legacy.close();
  }
  expect(await db.listCrews()).toEqual([]);
  const crew = await db.saveCrew("Cast", active.data.dancers);
  await db.saveCrew("Solo", active.data.dancers.slice(0, 1), crew.id);
  await db.deleteCrew(crew.id);
  db.close();
  expect(await other.list()).toEqual([
    { ...next, versionIds: [] },
    { ...active, versionIds: [] },
  ]);
  const { track, ...row } = await other.initialize(sample());
  expect(row).toEqual(active);
  expect(track?.name).toBe(active.music);
  expect(await track?.text()).toBe("audio");
});
