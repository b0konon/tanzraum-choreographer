import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import {
  createCastProject,
  planCast,
  type CastChange,
} from "../src/castVariation";
import {
  activeId,
  edit,
  get,
  init,
  listProjects,
  switchProject,
} from "../src/editor";
import { createExport } from "../src/exportFiles";
import { sample } from "../src/model";
import { library, projectFiles, validateRoutine } from "../src/storage";

function choreography() {
  const data = sample();
  data.markers = [{ id: "m", name: "Chorus", start: 5, end: 15 }];
  data.groups = [
    { id: "a", name: "Trio", members: [7, 0, 3] },
    { id: "b", name: "Gone", members: [2, 0] },
  ];
  for (const [i, form] of data.forms.entries()) {
    form.locked = form.points.map((_, j) => j === 3);
    form.facing = form.points.map((_, j) => (j === 3 ? 225 : null));
    form.wings = form.points.map((_, j) => (j === 3 && !i ? "left" : null));
    if (!form.travel) continue;
    form.timings = form.points.map((_, j) => (j === 3 ? [0.2, 0.8] : null));
    form.controls = form.points.map((_, j) =>
      j === 3
        ? [
            [10, 20],
            [75, 90],
          ]
        : j === 7
          ? [30, 40]
          : null,
    );
  }
  return data;
}

const substitute = { name: "Sam", color: "#AbC123" };
const changes = [{ index: 0 }, { index: 3, substitute }, { index: 2 }];

test("gaps preserve every remaining role and substitutions inherit all movement data", () => {
  const source = choreography(),
    original = structuredClone(source);
  const crewMember = { ...substitute, name: " Sam " };
  const { data, error } = planCast(source, "  Saturday  ", [
    { index: 0 },
    { index: 3, substitute: crewMember },
    { index: 2 },
  ]);
  expect(error).toBeNull();
  expect(validateRoutine(data!)).toBe(data);
  expect(data!.title).toBe("Saturday");
  expect(data!.dancers).toEqual([
    source.dancers[1],
    substitute,
    ...source.dancers.slice(4),
  ]);
  expect(data!.groups).toEqual([{ id: "a", name: "Trio", members: [5, 1] }]);
  expect(data!.markers).toEqual(source.markers);
  expect(data!.forms).toEqual(
    source.forms.map((form) =>
      Object.fromEntries(
        Object.entries(form).map(([field, value]) => [
          field,
          Array.isArray(value)
            ? value.filter((_, i) => i !== 0 && i !== 2)
            : value,
        ]),
      ),
    ),
  );
  data!.dancers[1].name = "Edited";
  data!.forms[0].points[1][0] = 45;
  data!.forms[0].timings![1]![0] = 0;
  data!.markers![0].name = "Edited";
  expect(crewMember.name).toBe(" Sam ");
  expect(source).toEqual(original);
});

test("rejects invalid changes and collisions only for newly assigned names", () => {
  const source = sample();
  source.dancers[1].name = "Mia";
  const replace = (name: string, color = "#abcdef") => ({
    index: 3,
    substitute: { name, color },
  });
  const invalid: CastChange[][] = [
    [],
    [{ index: -1 }],
    [{ index: 8 }],
    [{ index: 0.5 }],
    [{ index: 3 }, replace("Sam")],
    source.dancers.map((_, index) => ({ index })),
    [replace(" ")],
    [replace("x".repeat(81))],
    [replace("Sam", "#fff")],
    [replace(" Finn ")],
    [replace(" mia ")],
    [
      replace("Éva"),
      { index: 4, substitute: { ...substitute, name: "E\u0301VA" } },
    ],
  ];
  for (const list of invalid)
    expect(planCast(source, "Show", list)).toEqual({
      data: null,
      error: expect.any(String),
    });
  for (const title of [" ", "a".repeat(46)])
    expect(planCast(source, title, changes).error).toBeTruthy();
  expect(planCast(source, "Show", [replace("Sam")]).error).toBeNull();
  expect(
    planCast(source, "Show", [replace("Kai"), { index: 7 }]).error,
  ).toBeNull();
});

test("creates a separate project with pending edits and music, round-trips exports and reopens both casts", async () => {
  const track = new File(["audio"], "song.wav", { type: "audio/wav" });
  const original = await library.create({ data: choreography(), track });
  await init();
  const crew = await library.saveCrew("Stand-ins", [substitute]);
  expect(await createCastProject("Saturday", [])).toBeTruthy();
  expect(activeId()).toBe(original.id);
  edit((draft) => {
    draft.forms[0].note = "Latest edit";
  });
  const source = get().data;
  expect(
    await createCastProject("Saturday", [
      { index: 0 },
      { index: 3, substitute: crew.dancers[0] },
      { index: 2 },
    ]),
  ).toBeNull();
  const id = activeId()!;
  expect(id).not.toBe(original.id);
  expect(get().past).toEqual([]);
  expect(get().data).toEqual(planCast(source, "Saturday", changes).data);
  expect(await get().track!.text()).toBe("audio");
  const file = await createExport(get().data, {
    format: "project",
    track: get().track,
  });
  const imported = await projectFiles.open(file);
  expect(imported.data).toEqual(get().data);
  expect(await imported.track!.text()).toBe("audio");

  edit((draft) => {
    draft.dancers[1].name = "New name";
  });
  await switchProject(() => library.open(original.id));
  expect(get().data).toEqual(source);
  expect(await get().track!.text()).toBe("audio");
  expect(await library.listCrews()).toEqual([crew]);
  await switchProject(() => library.open(id));
  expect(get().data.dancers[1].name).toBe("New name");
  expect(await listProjects()).toHaveLength(2);
});
