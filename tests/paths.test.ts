import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { edit, get, historyStep, init, listProjects } from "../src/editor";
import { inspectMove } from "../src/formations";
import { removeDancer, sample, type Point } from "../src/model";
import { pathPoint } from "../src/paths";
import { library, projectFiles, validateRoutine } from "../src/storage";

const stage = { width: 10, depth: 5, speed: 2, spacing: 0.1 };
const start: Point = [0, 0],
  end: Point = [100, 0],
  bend: Point = [50, 100];

test("quadratic travel uses normalized time and defaults to straight", () => {
  expect(pathPoint(start, end, bend, 0)).toEqual(start);
  expect(pathPoint(start, end, bend, 1)).toEqual(end);
  expect(pathPoint(start, end, bend, 0.25)).toEqual([25, 37.5]);
  for (const control of [null, undefined])
    expect(pathPoint(start, end, control, 0.25)).toEqual([25, 0]);
});

test("speed uses physical arc length, including a return to the same spot", () => {
  expect(inspectMove([start], [end], 5, stage).issues).toEqual([]);
  const move = inspectMove([start], [end], 5, stage, [bend]);
  expect(move.max).toBeCloseTo(5 * (Math.SQRT2 + Math.asinh(1)), 9);
  expect(move.issues).toEqual([
    { kind: "speed", i: 0, distance: move.max, t: 0 },
  ]);
  expect(inspectMove([start], [start], 0, stage, [end]).total).toBe(10);
  expect(inspectMove([start], null, 0, stage, [end]).total).toBe(0);
});

test("a curve avoids a straight crossing and detects a narrow off-center pass", () => {
  const check = (point: Point, control?: Point) =>
    inspectMove([start, point], [end, point], 1000, { ...stage, width: 1000 }, [
      control ?? null,
      null,
    ]).issues;
  expect(check([50, 0])[0].kind).toBe("collision");
  expect(check([50, 0], bend)).toEqual([]);
  const t = 0.314159;
  const point = pathPoint(start, end, bend, t);
  expect(check(point)).toEqual([]);
  const [issue] = check(point, bend);
  expect(issue.kind).toBe("collision");
  expect(issue.distance).toBeCloseTo(0, 8);
  expect(issue.t).toBeCloseTo(t, 10);
});

test("two curves can have two local minima, with a collision at the later one", () => {
  // Relative x vanishes at .25 and .75, relative y only at .75.
  const { issues } = inspectMove(
    [
      [18.75, 0],
      [0, 30],
    ],
    [
      [18.75, 40],
      [0, 30],
    ],
    10,
    stage,
    [
      [0, 30],
      [31.25, 40],
    ],
  );
  expect(issues).toHaveLength(1);
  expect(issues[0].t).toBeCloseTo(0.75, 9);
  expect(issues[0].distance).toBeCloseTo(0, 9);
});

test("controls validate in roster order and round-trip in both file formats", async () => {
  const data = sample();
  expect(validateRoutine(data)).toBe(data);
  const form = data.forms[0];
  form.controls = data.dancers.map((_, i) => (i === 2 ? bend : null));
  removeDancer(data, 1);
  expect(form.controls[1]).toEqual(bend);
  for (const file of [
    await projectFiles.save({ data }),
    new Blob([JSON.stringify(data)]),
  ])
    expect((await projectFiles.open(file)).data).toEqual(data);
  for (const controls of [
    null,
    {},
    [],
    ...[[1], [1, 2, 3], [-1, 0], [0, 101], [NaN, 0], ["1", 0], false].map((v) =>
      data.dancers.map(() => v),
    ),
  ]) {
    Object.assign(form, { controls });
    expect(() => validateRoutine(data)).toThrow();
  }
});

test("sequence edits preserve unchanged moves and are undoable", async () => {
  const data = sample();
  const controls = data.dancers.map((_, i) => (i === 0 ? bend : null));
  for (const form of data.forms.slice(0, 3))
    form.controls = structuredClone(controls);
  const { id } = await library.create({ data });
  await init();
  edit((d) => {
    d.forms.splice(1, 0, structuredClone(d.forms[0]));
  });
  expect(get().data.forms[0].controls).toBeUndefined();
  expect(get().data.forms[1].controls).toEqual(controls);
  edit((d) => {
    d.forms.splice(2, 1);
  });
  expect(get().data.forms[1].controls).toBeUndefined();
  expect(get().data.forms[2].controls).toEqual(controls);
  historyStep();
  expect(get().data.forms[1].controls).toEqual(controls);
  historyStep(true);
  expect((await listProjects()).find((row) => row.id === id)?.data).toEqual(
    get().data,
  );
  edit((d) => {
    const [current] = d.forms.splice(2, 1);
    d.forms.splice(3, 0, current);
  });
  expect(get().data.forms[3].controls).toBeUndefined();
});
