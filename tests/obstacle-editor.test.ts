import "fake-indexeddb/auto";
import { createElement, createRef, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test } from "vitest";
import { get, historyStep, init, listProjects, seek, set, useEditor } from "../src/editor";
import { defaultStage } from "../src/formations";
import { sample, type Obstacle } from "../src/model";
import {
  addObstacle,
  change,
  draftOf,
  fieldRange,
  maxObstacles,
  measure,
  moveBy,
  resizeBy,
  saveObstacles,
  step,
  withField,
  type Corner,
} from "../src/obstacleEditing";
import { ObstacleButton, ObstacleDialog } from "../src/ObstacleEditor";
import { library, validateRoutine } from "../src/storage";

const none = () => {};
const stage = defaultStage; // 10 × 7 m.
const table: Obstacle = {
  id: "table",
  name: "Table",
  kind: "prop",
  shape: "rect",
  x: 50,
  y: 50,
  width: 20,
  height: 20,
};
const accepted = (...obstacles: Obstacle[]) =>
  validateRoutine({ ...sample(), obstacles: structuredClone(obstacles) });
/** Server rendering reads the store's initial state. */
function render(element: ReactElement) {
  Object.assign(useEditor.getInitialState(), { data: get().data });
  return renderToStaticMarkup(element);
}
const dialog = (obstacles?: Obstacle[]) => {
  set({ data: { ...sample(), obstacles } });
  return render(
    createElement(ObstacleDialog, {
      opener: createRef<HTMLButtonElement>(),
      onClose: none,
    }),
  );
};
const button = () => render(createElement(ObstacleButton, { onOpen: none }));
const tag = (html: string, id: string) =>
  html.match(new RegExp(`<(?:button|input)[^>]*id="${id}"[^>]*>`))?.[0];

beforeEach(async () => {
  globalThis.alert = none;
  await library.create({ data: sample() });
  await init();
});
afterEach(async () => {
  await listProjects();
});

test("fields measure the center from the left and the audience", () => {
  const object = { ...table, x: 30, y: 80 };
  expect(measure(object, stage).left).toBeCloseTo(3);
  expect(measure(object, stage).front).toBeCloseTo(1.4);
  expect(measure(object, stage).width).toBeCloseTo(2);
  expect(measure(object, stage).depth).toBeCloseTo(1.4);
  expect(withField(object, stage, "front", 2.8).y).toBeCloseTo(60);
  expect(withField(object, stage, "left", 4).x).toBeCloseTo(40);
  expect(withField(object, stage, "depth", 0.7).height).toBeCloseTo(10);
});

test("a larger size moves the object in instead of over the edge", () => {
  const corner = { ...table, x: 90, y: 90 };
  const wide = withField(corner, stage, "width", 6);
  expect(wide).toMatchObject({ width: 60, x: 70, y: 90 });
  const full = withField(wide, stage, "width", 10);
  expect(full).toMatchObject({ width: 100, x: 50 });
  expect(fieldRange(full, stage, "left")).toEqual([5, 5]);
  expect(fieldRange(corner, stage, "width")).toEqual([0.05, 10]);
});

test("dragging stops at the edges and lands on round numbers", () => {
  const moved = moveBy(table, stage, 1.234, -0.512);
  expect(measure(moved, stage).left).toBeCloseTo(6.25);
  expect(measure(moved, stage).front).toBeCloseTo(4);
  expect(moveBy(table, stage, 99, 99)).toMatchObject({ x: 90, y: 90 });
  // Sliding along one axis keeps an exact value on the other.
  expect(moveBy({ ...table, y: 33.333 }, stage, 1, 0).y).toBe(33.333);
});

test("a corner drag keeps the opposite corner in place", () => {
  const sides = (o: Obstacle) => [
    o.x - o.width / 2,
    o.x + o.width / 2,
    o.y - o.height / 2,
    o.y + o.height / 2,
  ];
  const near = (o: Obstacle, expected: number[]) =>
    sides(o).forEach((side, i) => expect(side).toBeCloseTo(expected[i]));
  near(resizeBy(table, stage, { x: 1, y: 1 }, 1, 0.7), [40, 70, 40, 70]);
  near(resizeBy(table, stage, { x: -1, y: -1 }, 1, 0.7), [50, 60, 50, 60]);
  near(resizeBy(table, stage, { x: 1, y: -1 }, 99, -99), [40, 100, 0, 60]);
  // Pulling a corner past the other one leaves the smallest size.
  near(resizeBy(table, stage, { x: 1, y: 1 }, -99, 0), [40, 40.5, 40, 60]);
});

test("whatever the editor makes can be saved and opened again", () => {
  const corners: Corner[] = [
    { x: -1, y: -1 },
    { x: 1, y: -1 },
    { x: -1, y: 1 },
    { x: 1, y: 1 },
  ];
  const stages = [stage, { ...stage, width: 0.1, depth: 0.1 }, { ...stage, width: 13.7, depth: 999 }];
  for (const floor of stages)
    for (const kind of ["prop", "zone"] as const) {
      let object = addObstacle([], kind, floor);
      accepted(object);
      for (let i = 0; i < 200; i++) {
        const dx = Math.sin(i * 7.3) * floor.width,
          dy = Math.cos(i * 3.1) * floor.depth;
        object =
          i % 2
            ? moveBy(object, floor, dx, dy)
            : resizeBy(object, floor, corners[(i / 2) % 4], dx, dy);
        accepted(object);
      }
    }
});

test("new objects get their own name, id and spot", () => {
  const all: Obstacle[] = [];
  for (let i = 0; i < 6; i++)
    all.push(addObstacle(all, i % 2 ? "zone" : "prop", stage));
  expect(all.map((o) => o.name)).toEqual([
    "Prop 1", "Zone 1", "Prop 2", "Zone 2", "Prop 3", "Zone 3",
  ]);
  expect(new Set(all.map((o) => `${o.x},${o.y}`)).size).toBe(6);
  accepted(...all);
});

test("saving is one undo step that leaves dancers and the playhead alone", () => {
  seek(18.25);
  const { forms, dancers } = get().data;
  const zone = { ...table, id: "zone", name: "  Pit ", kind: "zone" as const };
  expect(saveObstacles([table, zone])).toBe(true);
  expect(get().data.obstacles).toEqual([table, { ...zone, name: "Pit" }]);
  expect(get().data).toMatchObject({ forms, dancers });
  expect(get()).toMatchObject({ time: 18.25, index: 2 });
  expect(get().past).toHaveLength(1);
  expect(saveObstacles([table, zone])).toBe(false);
  expect(saveObstacles([{ ...table, name: " " }])).toBe(false);
  expect(get().past).toHaveLength(1);
  historyStep();
  expect(get().data.obstacles).toBeUndefined();
  historyStep(true);
  expect(get().data.obstacles).toHaveLength(2);
  saveObstacles([]);
  expect("obstacles" in get().data).toBe(false);
});

test("the draft undoes typing as one step and restores removed objects", () => {
  const start = draftOf([table]);
  const named = (name: string) => [{ ...table, name }];
  let draft = change(start, named("T"), "name:table");
  draft = change(draft, named("Tab"), "name:table");
  expect(draft.past).toHaveLength(1);
  draft = change(draft, []);
  expect(change(draft, [])).toBe(draft);
  draft = step(draft);
  expect(draft.now[0].name).toBe("Tab");
  draft = step(draft);
  expect(draft.now).toEqual([table]);
  expect(step(draft)).toBe(draft);
  expect(step(step(draft, true), true).now).toEqual([]);
  // A new change leaves nothing to redo.
  expect(change(draft, []).future).toEqual([]);
});

test("the dialog offers named, metre-based controls for the selected object", () => {
  const html = dialog([table, { ...table, id: "pit", name: "Pit", kind: "zone", shape: "ellipse" }]);
  expect(html).toContain('aria-label="Table, prop, 2 × 1.4 m"');
  expect(html).toContain('aria-label="Pit, zone, 2 × 1.4 m"');
  expect(tag(html, "obstacleName")).toContain('value="Table"');
  expect(tag(html, "obstacle-width")).toContain('value="2"');
  expect(tag(html, "obstacle-front")).toContain('value="3.5"');
  expect(html).toContain("Width (m)");
  expect(html.match(/data-corner=/g)).toHaveLength(4);
  expect(html).toMatch(/data-value="rect"[^>]*aria-pressed="true"/);
  expect(html).toContain("check the center of each dancer");
  // Nothing to save or undo yet.
  for (const id of ["saveObstacles", "undoObstacle", "redoObstacle"])
    expect(tag(html, id)).toContain("disabled");
});

test("an empty stage explains what to add, a full one stops", () => {
  const empty = dialog();
  expect(empty).toContain("Mark furniture");
  expect(tag(empty, "obstacleName")).toBeUndefined();
  expect(empty).not.toMatch(/data-add="prop"[^>]*disabled/);
  const full = dialog(
    Array.from({ length: maxObstacles }, (_, i) => ({ ...table, id: "o" + i })),
  );
  expect(full.match(/<button[^>]*data-add="(prop|zone)"[^>]*>/g)!.every((b) => b.includes("disabled"))).toBe(true);
  expect(full).toContain("up to 100 objects");
});

test("the button says how many objects are on stage", () => {
  expect(button()).toContain('aria-label="Props and zones"');
  saveObstacles([table]);
  expect(button()).toContain('aria-label="Props and zones, 1 on stage"');
});
