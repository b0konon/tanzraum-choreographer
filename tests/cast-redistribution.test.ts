import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { planCast, createCastProject } from "../src/castVariation";
import {
  activeId,
  get,
  init,
  switchProject,
  edit,
  historyStep,
} from "../src/editor";
import { library, validateRoutine } from "../src/storage";
import { line, sample } from "../src/model";
import { metric, stageSettings } from "../src/formations";

const substitute = { name: "Sam", color: "#123456" };

test("only onstage gaps in selected formations trigger redistribution", () => {
  const source = sample();
  const gap = [{ index: 1 }];
  const plain = planCast(source, "Show", gap);
  expect(planCast(source, "Show", gap, [])).toEqual(plain);
  const scope = [3, 1, 1, -1, 50, 2.5] as const;
  const { data, adjusted } = planCast(source, "Show", gap, scope);
  expect(adjusted).toEqual([1, 3]);
  expect(data!.forms[1].points).toEqual([...line(3, 26), ...line(4, 74)]);
  for (const i of [0, 2, 4, 5])
    expect(data!.forms[i]).toEqual(plain.data!.forms[i]);
  expect(
    planCast(source, "Show", [{ index: 1, substitute }], scope).adjusted,
  ).toEqual([]);
  source.forms[1].wings = source.dancers.map((_, i) =>
    i === 1 ? "left" : null,
  );
  expect(planCast(source, "Show", gap, [1]).adjusted).toEqual([]);
});

test("anchored diagonal keeps role order, wings, controls and timings", () => {
  const source = sample(),
    form = source.forms[1];
  form.points = [10, 20, 30, 40, 50, 60, 70, 80].map((x) => [x, 90 - x]);
  form.wings = form.points.map((_, i) => (i === 7 ? "right" : null));
  form.locked = form.points.map((_, i) => i === 4);
  form.controls = form.points.map(() => [
    [12, 22],
    [80, 40],
  ]);
  form.timings = form.points.map(() => [0.1, 0.6]);
  form.facing = form.points.map(() => 90);
  const original = structuredClone(source);
  const changes = [{ index: 1 }, { index: 0, substitute }];
  const plain = planCast(source, "Show", changes).data!;
  const { data, adjusted } = planCast(source, "Show", changes, [1]);
  expect(adjusted).toEqual([1]);
  const moved = data!.forms[1].points;
  expect(moved[1][0]).toBeCloseTo(10 + 40 / 3);
  expect(moved[1][1]).toBeCloseTo(80 - 40 / 3);
  for (const i of [0, 3, 4, 5, 6])
    expect(moved[i]).toEqual(plain.forms[1].points[i]);
  plain.forms[1].points = moved;
  expect(data).toEqual(plain);
  expect(validateRoutine(data!)).toBe(data);
  moved[0][0] = 42;
  expect(source).toEqual(original);
});

test.each([true, false])(
  "evenly spaces a physical curve on a wide stage, closed=%s",
  (closed) => {
    const source = sample();
    const stage = (source.stage = {
      ...stageSettings(source),
      width: 16,
      depth: 6,
    });
    const form = source.forms[2];
    form.points = source.dancers.map((_, i) => {
      const theta = closed ? (i * Math.PI) / 4 : (i * Math.PI) / 7;
      return [50 + 12.5 * Math.cos(theta), 50 + (100 / 3) * Math.sin(theta)];
    });
    const { data, adjusted } = planCast(source, "Show", [{ index: 2 }], [2]);
    expect(adjusted).toEqual([2]);
    const points = data!.forms[2].points.map((point) => metric(point, stage));
    points.forEach(([x, y], i) => {
      expect(Math.hypot(x - 8, y - 3)).toBeCloseTo(2);
      if (!closed && !i) return;
      const [u, v] = points[(i + 6) % 7];
      expect(Math.hypot(x - u, y - v)).toBeCloseTo(
        4 * Math.sin(Math.PI / (closed ? 7 : 12)),
      );
    });
  },
);

test("irregular layouts move local neighbours only and reject new spacing problems", () => {
  const source = sample();
  const form = source.forms[0];
  form.points = [
    [40, 40],
    [30, 40],
    [50, 41],
    [90, 90],
    [80, 70],
    [10, 10],
    [80, 20],
    [15, 65],
  ];
  const gap = [{ index: 0 }];
  const { data, adjusted } = planCast(source, "Show", gap, [0]);
  expect(adjusted).toEqual([0]);
  expect(data!.forms[0].points[0][0]).toBeGreaterThan(30);
  expect(data!.forms[0].points.slice(2)).toEqual(form.points.slice(3));
  source.stage = { ...stageSettings(source), spacing: 1.9 };
  expect(planCast(source, "Show", gap, [0]).adjusted).toEqual([]);
});

test("saved redistribution matches the preview and leaves the original independent of undo", async () => {
  const original = await library.create({ data: sample() });
  await init();
  const source = structuredClone(get().data);
  const changes = [{ index: 0 }];
  const preview = planCast(source, "Show", changes, [1, 2]);
  expect(preview.adjusted).toEqual([1, 2]);
  expect(await createCastProject("Show", changes, [1, 2])).toBeNull();
  const id = activeId()!;
  expect(id).not.toBe(original.id);
  expect(get().past).toEqual([]);
  expect(get().data).toEqual(preview.data);
  edit((draft) => {
    draft.forms[1].points[0][0] = 35;
  });
  historyStep();
  expect(get().data).toEqual(preview.data);
  await switchProject(() => library.open(original.id));
  expect(get().data).toEqual(source);
  await switchProject(() => library.open(id));
  expect(get().data).toEqual(preview.data);
});

test("keeps a stretched semicircle on the original arc and anchors a substituted ring role", () => {
  const source = sample();
  source.forms[0].points = source.dancers.map((_, i) => [
    50 - 42 * Math.cos((i * Math.PI) / 7),
    78 - 60 * Math.sin((i * Math.PI) / 7),
  ]);
  const { data, adjusted } = planCast(source, "Show", [{ index: 3 }], [0]);
  expect(adjusted).toEqual([0]);
  data!.forms[0].points.forEach(([x, y], i) => {
    expect(x).toBeCloseTo(50 - 42 * Math.cos((i * Math.PI) / 6));
    expect(y).toBeCloseTo(78 - 60 * Math.sin((i * Math.PI) / 6));
  });
  const ring = planCast(
    source,
    "Show",
    [{ index: 3 }, { index: 1, substitute }],
    [2],
  );
  expect(ring.adjusted).toEqual([2]);
  expect(ring.data!.forms[2].points[1]).toEqual(source.forms[2].points[1]);
});
