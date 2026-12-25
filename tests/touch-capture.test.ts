import { readFileSync } from "node:fs";
import { createElement, useState, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { defaultStage } from "../src/formations";
import { sample, type Formation, type PathControl } from "../src/model";
import { usePathTools } from "../src/PathTools";
import { lostOwnCapture } from "../src/pointers";
import { useSelection } from "../src/SelectionTools";
import { usePointers, type Timeline } from "../src/TimelineView";

// A finger is captured by what it touches. When a container takes over, that
// child may report the loss, and the event bubbles to the container.
afterEach(() => vi.unstubAllGlobals());

type Handler = (e: unknown) => void;
type Handlers = Record<string, Handler>;

/**
 * Runs one step per render, so each handler sees the state left by the last.
 * A state update while rendering makes the server renderer start over.
 */
function play<T>(hook: () => T, steps: ((now: T) => void)[]) {
  let last!: T;
  let step = 0;
  renderToStaticMarkup(
    createElement(function Probe() {
      const [, again] = useState(0);
      last = hook();
      if (step < steps.length) {
        steps[step++](last);
        again(step);
      }
      return null;
    }),
  );
  return last;
}

const box = { left: 0, top: 0, width: 1000, height: 1000 };
const floor = {
  setPointerCapture: () => {},
  getBoundingClientRect: () => box,
};
const touch = (x: number, target: unknown, currentTarget: unknown = floor) => ({
  target,
  currentTarget,
  pointerId: 7,
  pointerType: "touch",
  isPrimary: true,
  button: 0,
  clientX: x,
  clientY: 500,
  timeStamp: x,
});

test("only the listening element's own loss counts", () => {
  const child = {} as Element;
  expect(lostOwnCapture({ target: child, currentTarget: child })).toBe(true);
  expect(
    lostOwnCapture({ target: child, currentTarget: {} as Element }),
  ).toBe(false);
});

const form: Formation = { ...sample().forms[0], points: [[50, 50]] };
const person = {
  dataset: { index: "0" },
  closest: () => person,
};
const drags = (lost: unknown) =>
  play(
    () => useSelection(form, defaultStage, 0, () => {}),
    [
      (s) => (s.events as unknown as Handlers).onPointerDown(touch(500, person)),
      (s) =>
        (s.events as unknown as Handlers).onLostPointerCapture(
          touch(500, lost),
        ),
      (s) => (s.events as unknown as Handlers).onPointerMove(touch(600, floor)),
    ],
  ).preview[0][0];
test("a dancer keeps following a finger that its button lost", () => {
  expect(drags(person)).toBeCloseTo(60);
  expect(drags(floor)).toBe(50);
});

test("a boundary keeps following a finger that its handle lost", () => {
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  const grip = {
    dataset: { index: "0", boundary: "end" },
    closest: () => grip,
  };
  const drag = (lost: unknown) => {
    const adjust = vi.fn(() => ({ time: 0 })),
      commit = vi.fn();
    const timeline = {
      current: () => ({ start: 0, span: 48 }),
      dragging: { current: false },
      drafting: { current: null },
      cancel: () => {},
      adjust,
      commit,
    } as unknown as Timeline;
    let on!: Handlers;
    renderToStaticMarkup(
      createElement(function Probe() {
        on = usePointers(timeline) as unknown as Handlers;
        return null;
      }),
    );
    on.onPointerDown(touch(500, grip));
    commit.mockClear(); // Starting a drag settles keyboard changes.
    on.onLostPointerCapture(touch(500, lost));
    on.onPointerMove(touch(540, floor));
    on.onPointerUp(touch(540, floor));
    return [adjust.mock.calls.length > 0, commit.mock.calls.length > 0];
  };
  expect(drag(grip)).toEqual([true, true]);
  expect(drag(floor)).toEqual([false, false]);
});

test("the nearer S-curve handle takes a finger from the one on top", () => {
  const control: PathControl = [
    [45, 50],
    [47, 50],
  ];
  const { dancers } = sample();
  const from: Formation = { ...form, points: [[30, 50]], controls: [control] },
    next: Formation = { ...form, points: [[70, 50]] };
  const buttons = Object.fromEntries(
    (["pathHandle", "pathHandle2"] as const).map((id, i) => [
      id,
      {
        id,
        parentElement: floor,
        setPointerCapture: () => {},
        getBoundingClientRect: () => ({
          left: control[i][0] * 10 - 22,
          top: 478,
          width: 44,
          height: 44,
        }),
      },
    ]),
  );
  vi.stubGlobal("document", {
    getElementById: (id: string) => buttons[id],
  });
  type Tools = ReturnType<typeof usePathTools>;
  const on = (tools: Tools, which: number) =>
    (tools.handles as unknown as ReactElement<Handlers>[])[which].props;
  const drag = (lost: number) => {
    const [first, second] = [buttons.pathHandle, buttons.pathHandle2];
    return play(
      () =>
        usePathTools({
          form: from,
          next,
          points: from.points,
          dancers: dancers.slice(0, 1),
          stage: defaultStage,
          progress: 0,
          blocked: false,
        }),
      [
        (t) => t.enter(0),
        // On the second handle, but closer to the first.
        (t) => on(t, 1).onPointerDown(touch(452, second, second)),
        (t) => {
          const el = lost ? second : first;
          on(t, lost).onLostPointerCapture(touch(452, el, el));
        },
        (t) => on(t, 0).onPointerMove(touch(552, first, first)),
      ],
    ).controls?.[0];
  };
  expect(drag(1)).toEqual([
    [55, 50],
    [47, 50],
  ]);
  expect(drag(0)).toEqual(control);
});

test("Safari never starts a text selection on what can be dragged", () => {
  const rule = (file: string, selector: string) =>
    readFileSync(`src/${file}`, "utf8").split(`\n${selector} {`)[1].split("}")[0];
  for (const [file, selector] of [
    ["style.css", "#stage"],
    ["timing.css", ".timingGrip"],
    ["timeline.css", "#timeline"],
    ["obstacle-editor.css", ".obstacleStage"],
  ])
    expect(rule(file, selector)).toContain("-webkit-user-select: none");
  for (const [file, selector] of [
    ["style.css", ".person"],
    ["paths.css", ".pathHandle"],
    ["timing.css", ".timingGrip"],
    ["timeline.css", "#timeline"],
    ["obstacle-editor.css", ".obstacleTarget"],
    ["obstacle-editor.css", ".obstacleGrip"],
  ])
    expect(rule(file, selector)).toContain("touch-action: none");
});
