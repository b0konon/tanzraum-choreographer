import "fake-indexeddb/auto";
import Dexie from "dexie";
import { createLibrary, projectFiles } from "../src/storage";
import { test } from "vitest";
import type { Routine } from "../src/model";

async function testStorage() {
  const name = "tanzraum-test-" + crypto.randomUUID();
  const db = createLibrary(name);
  const assert = (ok: unknown, message: string) => {
    if (!ok) throw Error(message);
  };
  const rejects = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch {
      return;
    }
    throw Error("Expected rejection");
  };
  const data: Routine = {
    title: "Test",
    stage: { width: 12.5, depth: 5, speed: 2, spacing: 0.8 },
    dancers: [{ name: "A", color: "#123456" }],
    forms: [
      {
        name: "Intro",
        points: [[5, 6]],
        note: "Hold",
        duration: 4,
        travel: 1,
      },
    ],
  };
  const track = new File(["fixture"], "test.webm", { type: "audio/webm" });
  try {
    const first = await db.initialize(data);
    await db.save(first.id, first.revision, { data, track }, true);
    await rejects(() =>
      db.save(first.id, first.revision, { data, track: null }, true),
    );
    const saved = await db.open(first.id);
    assert((await saved.track?.text()) === "fixture", "Music persisted");
    const copy = await db.duplicate(first.id);
    assert(
      copy.id !== first.id && copy.track?.name === track.name,
      "Independent copy",
    );
    const listed = (await db.list()).find((row) => row.id === copy.id)!;
    const restored = await db.remove(listed, copy.id);
    assert(restored.id === first.id, "Deletion selects remaining project");
    for (const media of [track, null]) {
      const file = await projectFiles.save({ data, track: media });
      const imported = await projectFiles.open(file);
      assert(
        JSON.stringify(imported.data) === JSON.stringify(data),
        "Choreography round trip",
      );
      assert(
        media ? (await imported.track?.text()) === "fixture" : !imported.track,
        "Optional music",
      );
    }
    const legacy = await projectFiles.open(new Blob([JSON.stringify(data)]));
    assert(legacy.data.title === data.title, "Legacy JSON");
    await rejects(() => projectFiles.open(new Blob(["PKinvalid"])));
    await rejects(() => projectFiles.open(new Blob(['{"title":"broken"}'])));
  } finally {
    db.close();
    await Dexie.delete(name);
  }
}
test("library, conflicts, archive round trips and legacy import", testStorage);
