import { createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { defaultStage } from "../src/formations";
import { sample, type Formation } from "../src/model";
import { capture, guardTouches, pressOf, replaces } from "../src/pointers";
import { useSelection } from "../src/SelectionTools";
import { usePointers, type Timeline } from "../src/TimelineView";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Handlers = Record<string, (e: unknown) => void>;
const surface = {
  setPointerCapture: () => {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
};
const press = (x: number, target: unknown, more = {}) => ({
  target,
  currentTarget: surface,
  pointerId: 7,
  pointerType: "touch",
  isPrimary: true,
  button: 0,
  clientX: x,
  clientY: 500,
  timeStamp: x,
  ...more,
});

test("a guarded touch never reaches the browser's own gestures", () => {
  const on: Record<string, (e: unknown) => void> = {},
    options: unknown[] = [];
  const el = {
    addEventListener: (type: string, f: () => void, o: unknown) => {
      on[type] = f;
      options.push(o);
    },
    removeEventListener: (type: string) => delete on[type],
  } as unknown as HTMLElement;
  const field = { matches: () => true, blur: vi.fn() };
  vi.stubGlobal("document", { activeElement: field });
  const release = guardTouches(".person")(el)!;
  expect(options).toEqual([{ passive: false }, { passive: false }]);

  const send = (type: string, matches: boolean, cancelable = true) => {
    const preventDefault = vi.fn();
    const target = { closest: () => (matches ? {} : null) };
    on[type]({ type, cancelable, target, preventDefault });
    return preventDefault.mock.calls.length;
  };
  // Elsewhere, taps, scrolling and page zoom stay with the browser.
  expect(send("touchstart", false)).toBe(0);
  expect(field.blur).not.toHaveBeenCalled();
  expect(send("touchstart", true)).toBe(1);
  expect(field.blur).toHaveBeenCalledOnce();
  expect(send("touchmove", true)).toBe(1);
  expect(send("touchmove", true, false)).toBe(0);
  release();
  expect(on).toEqual({});
});

test("a press takes over from one that must be gone, not from a live one", () => {
  const old = pressOf(press(1, null) as never);
  const next = (more: object) => press(2, null, more) as never;
  expect(replaces(next({ pointerId: 8 }), old)).toBe(true);
  expect(replaces(next({ pointerId: 8, isPrimary: false }), old)).toBe(false);
  expect(replaces(next({ isPrimary: false }), old)).toBe(true);
  // The hand holding a pencil touches the screen too.
  const pen = { ...old, id: 3, type: "pen" };
  expect(replaces(next({}), pen)).toBe(false);
  expect(replaces(next({ pointerId: 4, pointerType: "pen" }), old)).toBe(true);
});

test("a touch that ended without a pointerup no longer counts", async () => {
  let lift!: (e: unknown) => void;
  vi.stubGlobal("window", {
    addEventListener: (_: string, f: typeof lift) => (lift = f),
  });
  vi.resetModules();
  const fresh = await import("../src/pointers");
  const old = { id: 3, type: "touch", since: 10 };
  const next = press(30, null, { isPrimary: false }) as never;
  lift({ touches: [{}], timeStamp: 20 });
  expect(fresh.replaces(next, old)).toBe(false);
  lift({ touches: [], timeStamp: 20 });
  expect(fresh.replaces(next, old)).toBe(true);
  expect(fresh.replaces(next, { ...old, since: 25 })).toBe(false);
  expect(fresh.replaces(next, { ...old, type: "mouse" })).toBe(false);
});

test("a refused capture doesn't stop the gesture", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const el = {
    setPointerCapture: () => {
      throw new DOMException("gone", "NotFoundError");
    },
  } as unknown as Element;
  expect(() => capture(el, 1)).not.toThrow();
  expect(warn).toHaveBeenCalledOnce();
});

const form: Formation = { ...sample().forms[0], points: [[50, 50]] };
const person = { dataset: { index: "0" }, closest: () => person };
/** Presses a dancer, then a second time, and drags with the second press. */
function drag(first: object | null, second: object) {
  const steps = [
    ...(first ? [(on: Handlers) => on.onPointerDown(press(500, person, first))] : []),
    (on: Handlers) => on.onPointerDown(press(500, person, second)),
    (on: Handlers) => on.onPointerMove(press(600, person, second)),
  ];
  let preview = 0;
  renderToStaticMarkup(
    createElement(function Probe() {
      const [step, next] = useState(0);
      const s = useSelection(form, defaultStage, 0, () => {});
      preview = s.preview[0][0];
      if (step < steps.length) {
        steps[step](s.events as unknown as Handlers);
        next(step + 1);
      }
      return null;
    }),
  );
  return preview;
}
test("a dancer moves despite a resting hand or a touch that never ended", () => {
  expect(drag(null, { isPrimary: false })).toBeCloseTo(60);
  expect(drag({ pointerId: 6 }, {})).toBeCloseTo(60);
  expect(drag({ pointerId: 6 }, { pointerType: "pen" })).toBeCloseTo(60);
  // A second finger leaves the first one's drag alone.
  expect(drag({ pointerId: 6 }, { isPrimary: false })).toBe(50);
});

test("touches that never ended don't block or pinch the timeline", () => {
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  const grip = {
    dataset: { index: "0", boundary: "end" },
    closest: () => grip,
  };
  const attempt = (held: object[], last: object) => {
    const adjust = vi.fn(() => ({ time: 0 })),
      move = vi.fn(),
      cancel = vi.fn();
    const timeline = {
      current: () => ({ start: 0, span: 48 }),
      dragging: { current: false },
      drafting: { current: null },
      cancel,
      commit: () => {},
      adjust,
      move,
    } as unknown as Timeline;
    let on!: Handlers;
    renderToStaticMarkup(
      createElement(function Probe() {
        on = usePointers(timeline) as unknown as Handlers;
        return null;
      }),
    );
    for (const more of held) on.onPointerDown(press(500, grip, more));
    on.onPointerDown(press(500, grip, last));
    on.onPointerMove(press(540, grip, last));
    return [adjust.mock.calls.length > 0, move.mock.calls.length > 0];
  };
  const stuck = [{ pointerId: 1 }, { pointerId: 2, isPrimary: false }];
  expect(attempt(stuck.slice(0, 1), {})).toEqual([true, false]);
  expect(attempt(stuck, {})).toEqual([true, false]);
  expect(attempt([{ pointerId: 1 }], { pointerType: "pen" })).toEqual([
    true,
    false,
  ]);
  // Two fingers still pinch, and a third or a palm changes nothing.
  expect(attempt(stuck.slice(0, 1), { isPrimary: false })).toEqual([
    false,
    true,
  ]);
  expect(attempt(stuck, { isPrimary: false })).toEqual([false, false]);
  expect(attempt([{ pointerId: 1, pointerType: "pen" }], {})).toEqual([
    false,
    false,
  ]);
});
