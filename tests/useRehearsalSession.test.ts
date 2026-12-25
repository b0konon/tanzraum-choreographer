import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { get, seek, set, useEditor } from "../src/editor";
import { togglePlay } from "../src/rehearsal";
import { useRehearsalSession } from "../src/useRehearsalSession";

let session: ReturnType<typeof useRehearsalSession>;
let root: Root;
function Probe() {
  session = useRehearsalSession();
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  set({ ...useEditor.getInitialState(), busy: false });
  // The probe renders no DOM nodes. React only needs an event host.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", {});
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), { hidden: false }),
  );
  vi.stubGlobal("window", { document, HTMLIFrameElement: class {} });
  const host = Object.assign(new EventTarget(), {
    nodeType: 1,
    tagName: "DIV",
    ownerDocument: document,
  });
  root = createRoot(host as unknown as HTMLElement);
  act(() => root.render(createElement(Probe)));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function hide(hidden: boolean) {
  Object.assign(document, { hidden });
  document.dispatchEvent(new Event("visibilitychange"));
}
function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

test("starts immediately by default and counts down once per delayed start", () => {
  expect(session.delay).toBe(0);
  act(session.toggle);
  expect(get().playing).toBe(true);
  act(() => session.setDelay(3));
  act(session.toggle);
  expect(get().playing).toBe(false);
  set({ rangeLoop: true, loopA: 1, loopB: 2 });
  act(session.toggle);
  expect(session.countdown).toBe(3);
  advance(1000);
  expect(session.countdown).toBe(2);
  advance(1999);
  expect(session.countdown).toBe(1);
  expect(get().playing).toBe(false);
  advance(1);
  expect(get()).toMatchObject({ playing: true, time: 1 });
  seek(1.9);
  seek(1);
  advance(3000);
  expect(session.countdown).toBeNull();
  expect(get().playing).toBe(true);
});

test.each([
  ["toggle", () => session.toggle()],
  ["cancel", () => session.cancel()],
  ["seek", () => seek(1)],
  ["project change", () => set({ data: { ...get().data } })],
  [
    "external play and pause",
    () => {
      togglePlay();
      togglePlay();
    },
  ],
  [
    "hidden",
    () => {
      hide(true);
      hide(false);
    },
  ],
] as const)("cancels a pending start on %s", (_, interrupt) => {
  act(() => session.setDelay(5));
  act(session.toggle);
  advance(1000);
  expect(session.countdown).toBe(4);
  act(interrupt);
  expect(session.countdown).toBeNull();
  advance(5000);
  expect(get().playing).toBe(false);
});

test("unmount cancels the timer", () => {
  act(() => session.setDelay(10));
  act(session.toggle);
  act(() => root.unmount());
  advance(10000);
  expect(get().playing).toBe(false);
});

function sentinel() {
  return Object.assign(new EventTarget(), {
    released: false,
    release: vi.fn(async () => {}),
  });
}

async function enable(enabled = true) {
  await act(async () => session.setKeepAwake(enabled));
}

test("reports missing support and rejected requests", async () => {
  await enable();
  expect(session.wakeStatus).toBe("unavailable");
  await enable(false);
  const request = vi.fn().mockRejectedValue(new Error("Denied"));
  vi.stubGlobal("navigator", { wakeLock: { request } });
  await enable();
  expect(session.wakeStatus).toBe("denied");
  await enable(false);
  expect(session.wakeStatus).toBe("off");
});

test("only holds a lock while opted in, mounted and visible", async () => {
  const first = sentinel(),
    second = sentinel(),
    third = sentinel();
  const request = vi
    .fn()
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(second)
    .mockResolvedValueOnce(third);
  vi.stubGlobal("navigator", { wakeLock: { request } });
  expect(session.keepAwake).toBe(false);
  expect(session.wakeStatus).toBe("off");
  act(() => hide(true));
  await enable();
  expect(request).not.toHaveBeenCalled();
  await act(async () => hide(false));
  expect(request).toHaveBeenCalledWith("screen");
  expect(session.wakeStatus).toBe("active");
  act(() => hide(true));
  expect(first.release).toHaveBeenCalledOnce();
  expect(session.wakeStatus).toBe("pending");
  await act(async () => hide(false));
  expect(session.wakeStatus).toBe("active");
  await enable(false);
  expect(second.release).toHaveBeenCalledOnce();
  expect(session.wakeStatus).toBe("off");
  await enable();
  act(() => root.unmount());
  expect(third.release).toHaveBeenCalledOnce();
  hide(true);
  hide(false);
  expect(request).toHaveBeenCalledTimes(3);
});

test("a stale request cannot replace a newer lock or mask system release", async () => {
  const stale = sentinel(),
    current = sentinel();
  let resolve!: (value: typeof stale) => void;
  const request = vi
    .fn()
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    )
    .mockResolvedValueOnce(current);
  vi.stubGlobal("navigator", { wakeLock: { request } });
  await enable();
  expect(session.wakeStatus).toBe("pending");
  act(() => hide(true));
  await act(async () => hide(false));
  await act(async () => resolve(stale));
  expect(stale.release).toHaveBeenCalledOnce();
  expect(current.release).not.toHaveBeenCalled();
  expect(session.wakeStatus).toBe("active");
  act(() => {
    current.dispatchEvent(new Event("release"));
  });
  expect(session.wakeStatus).toBe("denied");
});

test("releases a lock granted after unmount", async () => {
  const late = sentinel();
  let resolve!: (value: typeof late) => void;
  const request = () =>
    new Promise((done) => {
      resolve = done;
    });
  vi.stubGlobal("navigator", { wakeLock: { request } });
  await enable();
  act(() => root.unmount());
  await act(async () => resolve(late));
  expect(late.release).toHaveBeenCalledOnce();
});
