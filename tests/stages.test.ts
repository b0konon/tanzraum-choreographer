import "fake-indexeddb/auto";
import { afterEach, expect, test } from "vitest";
import {
  deleteStage,
  listStages,
  renameStage,
  saveStage,
  stageNameProblem,
  stageProblem,
  updateStage,
} from "../src/stages";

const studio = { width: 9, depth: 6.5, speed: 1.8, spacing: 0.75 };
const theatre = { width: 14, depth: 10, speed: 2.5, spacing: 1 };

afterEach(async () => {
  for (const { id } of await listStages()) await deleteStage(id);
});

test("stores an independent copy of the four settings only", async () => {
  const input = { ...studio, dancers: ["Mia"], title: "Routine" };
  const pending = saveStage("  Studio  ", input);
  input.width = 50;
  const saved = await pending;
  expect(saved).toEqual({
    id: expect.any(Number),
    updated: expect.any(Number),
    name: "Studio",
    stage: studio,
  });
  saved.stage.depth = 1;
  const [stored] = await listStages();
  expect(stored.stage).toEqual(studio);
  stored.stage.speed = 9;
  expect((await listStages())[0].stage).toEqual(studio);
});

test("serializes competing names, ignoring case and composition", async () => {
  const results = await Promise.allSettled([
    saveStage("Café", studio),
    saveStage(" CAFE\u0301 ", theatre),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(await listStages()).toHaveLength(1);
});

test("rename and update each leave the other half alone", async () => {
  const { id } = await saveStage("Studio", studio);
  await saveStage("Theatre", theatre);
  await expect(renameStage(id, "THEATRE")).rejects.toThrow(/already exists/);
  await expect(renameStage(id, " ")).rejects.toThrow(/Enter a name/);
  await updateStage(id, { ...theatre, spacing: 0.5 });
  await renameStage(id, " studio ");
  const row = (await listStages()).find((stage) => stage.id === id);
  expect(row).toMatchObject({
    name: "studio",
    stage: { ...theatre, spacing: 0.5 },
  });
});

test("deleted stages can't be changed or brought back", async () => {
  const { id } = await saveStage("Studio", studio);
  await deleteStage(id);
  for (const change of [
    () => deleteStage(id),
    () => renameStage(id, "Other"),
    () => updateStage(id, theatre),
    () => deleteStage(NaN),
  ])
    await expect(change()).rejects.toThrow("The saved stage no longer exists.");
  expect(await listStages()).toEqual([]);
});

test.each([
  ["width", 0.09],
  ["depth", 1000.01],
  ["speed", NaN],
  ["spacing", Infinity],
  ["spacing", 0],
  ["width", 3.456],
])("rejects %s of %s without changing anything", async (key, value) => {
  const { id } = await saveStage("Studio", studio);
  const bad = { ...studio, [key]: value };
  expect(stageProblem(bad)).toMatch(/must be between|decimals/);
  await expect(saveStage("Bad", bad)).rejects.toThrow();
  await expect(updateStage(id, bad)).rejects.toThrow();
  expect((await listStages()).map(({ stage }) => stage)).toEqual([studio]);
});

test("accepts the limits and every two-decimal value", () => {
  expect(stageProblem({ width: 0.1, depth: 1000, speed: 0.1, spacing: 0.29 })).toBeNull();
  for (let n = 10; n <= 100000; n++)
    if (stageProblem({ ...studio, width: Number((n / 100).toFixed(2)) }))
      throw Error(`${n / 100} was rejected`);
});

test("name problems say what to change", () => {
  const rows = [{ id: 1, name: "Studio", stage: studio, updated: 1 }];
  expect(stageNameProblem(` ${"x".repeat(80)} `, rows)).toBeNull();
  expect(stageNameProblem("x".repeat(81), rows)).toContain("81");
  expect(stageNameProblem(" STUDIO ", rows)).toContain("open that stage");
  expect(stageNameProblem("STUDIO", rows, 1)).toBeNull();
});
