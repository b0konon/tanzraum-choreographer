import { routineRevision } from "../src/routineRevision";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sample, type Point, type Routine } from "../src/model";
import { dancerPlace } from "../src/RehearsalStage";
import { loadBackground } from "../src/stageBackground";
import { prepareVideoFrame } from "../src/videoFrame";
import { setWing } from "../src/wings";

vi.mock("../src/stageBackground", () => ({ loadBackground: vi.fn() }));

type Box = { x: number; y: number; w: number; h: number };
type Picture = Box & { image: unknown; alpha: unknown };

// Records what is drawn. Each character is 0.55 em wide.
function recorder() {
  const texts: { value: string; x: number; y: number }[] = [],
    images: Picture[] = [],
    frames: Box[] = [],
    turns: Point[] = [],
    stack: object[] = [];
  let state: Record<string, unknown> = { font: "10px serif", globalAlpha: 0.5 },
    fills = 0;
  const size = () => Number(/([\d.]+)px/.exec(String(state.font))![1]);
  const nothing = () => {};
  const methods: Record<string, unknown> = {
    save: () => stack.push({ ...state }),
    restore: () => (state = stack.pop() as typeof state),
    ...Object.fromEntries(
      ["beginPath", "closePath", "arc", "arcTo", "ellipse", "rect", "clip"]
        .concat(["lineTo", "stroke", "fillRect", "setLineDash", "scale"])
        .map((name) => [name, nothing]),
    ),
    moveTo: (x: number, y: number) => turns.push([x, y]),
    fill: () => fills++,
    createRadialGradient: () => ({ addColorStop: nothing }),
    strokeRect: (x: number, y: number, w: number, h: number) =>
      frames.push({ x, y, w, h }),
    drawImage: (image: unknown, x: number, y: number, w: number, h: number) =>
      images.push({ image, x, y, w, h, alpha: state.globalAlpha }),
    measureText: (value: string) => ({
      width: Array.from(value).length * size() * 0.55,
    }),
    fillText: (value: string, x: number, y: number) => texts.push({ value, x, y }),
  };
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get: (_, key) => methods[String(key)] ?? state[String(key)],
    set: (_, key, value) => ((state[String(key)] = value), true),
  });
  return { ctx, texts, images, frames, turns, stack, state: () => state };
}

let layers: (ReturnType<typeof recorder> & { width: number; height: number })[];
beforeEach(() => {
  layers = [];
  vi.stubGlobal("document", {
    createElement: () => {
      const canvas = { width: 0, height: 0, ...recorder() };
      layers.push(canvas);
      return Object.assign(canvas, { getContext: () => canvas.ctx });
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function prepare(data: Routine) {
  const draw = await prepareVideoFrame(data),
    [scenery] = layers,
    outline = scenery.frames.at(-1)!, // One pixel outside the floor.
    floor = {
      x: outline.x + 1,
      y: outline.y + 1,
      w: outline.w - 2,
      h: outline.h - 2,
    },
    n = data.dancers.length;
  const frame = (time: number) => {
    const log = recorder();
    draw(log.ctx, time);
    const [back, ...rest] = log.images;
    return {
      ...log,
      back,
      shown: log.texts.map((t) => t.value),
      clock: log.texts
        .filter((t) => /^[\d:.]$/.test(t.value) && t.y === 54)
        .sort((a, b) => a.x - b.x)
        .map((t) => t.value)
        .join(""),
      centers: rest
        .slice(0, n)
        .map(({ x, y, w, h }): Point => [x + w / 2, y + h / 2]),
      names: rest.slice(n),
    };
  };
  return { draw, frame, floor, scenery };
}

function busy() {
  const data = sample(),
    [first, second] = data.forms;
  // Mia enters, Leo leaves, Zoe crosses backstage, Finn stays off.
  setWing(first, [0, 2, 3], "left");
  setWing(second, [1, 2], "right");
  setWing(second, [3], "left");
  first.controls = [null, [50, 90], null, null, [80, 10], [[10, 10], [90, 90]], null, null];
  first.timings = [null, [0, 0.5], null, null, [0.25, 0.75], null, [0.5, 1], null];
  first.facing = [90, 180, null, 45, null, 0, 270, 135];
  return data;
}

test("dancers are where rehearsal playback has them", async () => {
  const data = busy(),
    { frame, floor } = await prepare(data);
  let compared = 0;
  for (let time = 0; time < 48; time += 0.21) {
    const index = Math.min(5, Math.floor(time / 8)),
      { duration, travel } = data.forms[index],
      progress = travel
        ? Math.min(1, Math.max(0, (time - index * 8 - duration + travel) / travel))
        : 0,
      { centers } = frame(time);
    centers.forEach(([x, y], i) => {
      const { point, state } = dancerPlace(
        data.forms[index],
        data.forms[index + 1],
        i,
        progress,
      );
      if (state === "onstage") {
        compared++;
        expect(x).toBeCloseTo(floor.x + (point[0] / 100) * floor.w, 6);
        expect(y).toBeCloseTo(floor.y + (point[1] / 100) * floor.h, 6);
      } else expect(x < floor.x || x > floor.x + floor.w).toBe(true);
    });
  }
  expect(compared).toBeGreaterThan(1000);
});

test("entrances and exits glide between the floor and separate wing places", async () => {
  const { frame, floor } = await prepare(busy());
  const waiting = frame(0).centers;
  for (const i of [0, 2, 3]) expect(waiting[i][0]).toBeLessThan(floor.x - 46);
  expect(new Set([0, 2, 3].map((i) => waiting[i].join())).size).toBe(3);
  // Mia and Leo never jump, not even at the boundary at 8 s.
  let last = waiting;
  for (let time = 4.9; time < 11.1; time += 0.002) {
    const { centers } = frame(time);
    for (const i of [0, 1])
      expect(
        Math.hypot(centers[i][0] - last[i][0], centers[i][1] - last[i][1]),
      ).toBeLessThan(4);
    last = centers;
  }
  expect(frame(8).centers[1][0]).toBeGreaterThan(floor.x + floor.w + 46);
});

test("large casts stay inside the frame in the wings", async () => {
  const data = sample();
  data.dancers = Array.from({ length: 40 }, (_, i) => ({
    name: `Dancer number ${i}`,
    color: "#875beb",
  }));
  for (const form of data.forms)
    form.points = data.dancers.map((_, i): Point => [50, (i * 100) / 39]);
  setWing(data.forms[0], [...data.dancers.keys()], "left");
  setWing(data.forms[1], [...data.dancers.keys()], "right");
  const { frame } = await prepare(data);
  for (const time of [0, 8]) {
    const { centers, names } = frame(time);
    expect(new Set(centers.map(String)).size).toBe(40);
    for (const { x, y, w, h } of names) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(1280);
      expect(y).toBeGreaterThanOrEqual(104);
      expect(y + h).toBeLessThanOrEqual(720);
    }
  }
});

test("the floor keeps the stage's proportions inside the frame", async () => {
  for (const [width, depth] of [[10, 7], [30, 5], [5, 12]]) {
    layers = [];
    const { floor } = await prepare({
      ...sample(),
      stage: { width, depth, speed: 2, spacing: 0.8 },
    });
    expect(floor.w / floor.h).toBeCloseTo(width / depth);
    expect(floor.x).toBeGreaterThan(0);
    expect(floor.x + floor.w).toBeLessThan(1280);
    expect(floor.y).toBeGreaterThan(104);
    expect(floor.y + floor.h).toBeLessThan(720);
  }
});

test("shows the title, formation, move and time", async () => {
  const { frame, scenery } = await prepare(sample());
  expect(scenery.texts.map((t) => t.value)).toEqual(
    expect.arrayContaining(["Midnight Motion", "BACKSTAGE", "AUDIENCE", routineRevision(sample())]),
  );
  expect(frame(4.99).shown).toEqual(
    expect.arrayContaining(["Opening V", "Formation 1 of 6"]),
  );
  expect(frame(5).shown).toContain("Formation 1 of 6 · Moving to Two Rows");
  expect(frame(8).shown).toContain("Two Rows");
  expect(frame(4.99).clock).toBe("00:04.9");
  // Decimal times are not rounded down by floating point error.
  expect(frame(0.1 + 0.7).clock).toBe("00:00.8");
  // Music can outlast the last formation.
  const late = frame(75.25);
  expect(late.shown).toContain("Final Pose");
  expect(late.clock).toBe("01:15.2");
  expect(late.centers).toEqual(frame(40).centers);
});

test("shows the last marked count and its note, only if there are counts", async () => {
  const data = sample();
  expect((await prepare(data)).frame(3).shown).not.toContain("–");
  layers = [];
  data.counts = [
    { id: "a", time: 1, count: 1 },
    { id: "b", time: 2.5, count: 6, note: "Breathe in" },
  ];
  const { frame, scenery } = await prepare(data);
  expect(scenery.texts.map((t) => t.value)).toContain("Last marked");
  const count = (time: number) =>
    frame(time).texts.find((t) => t.x > 990 && t.x < 1060 && t.y === 55)?.value;
  expect(count(0)).toBe("–");
  expect(count(1)).toBe("1");
  expect(count(2.4)).toBe("1");
  expect(count(2.5)).toBe("6");
  expect(frame(2.4).shown).not.toContain("Breathe in");
  expect(frame(2.5).shown).toContain("Breathe in");
});

test("fits the decoded background to the floor and names the objects", async () => {
  const image = { naturalWidth: 400, naturalHeight: 100 };
  vi.mocked(loadBackground).mockResolvedValue(image as HTMLImageElement);
  for (const fit of ["contain", "cover", "fill"] as const) {
    layers = [];
    const data: Routine = {
      ...sample(),
      background: { src: "data:", opacity: 0.3, fit },
      obstacles: [
        { id: "a", name: "Piano", kind: "prop", shape: "rect", x: 80, y: 80, width: 20, height: 20 },
        { id: "b", name: "Pit", kind: "zone", shape: "ellipse", x: 1, y: 99, width: 2, height: 2 },
      ],
    };
    const { scenery, floor, frame } = await prepare(data),
      [drawn] = scenery.images;
    expect(drawn).toMatchObject({ image, alpha: 0.3 });
    expect(drawn.x + drawn.w / 2).toBeCloseTo(640);
    expect(drawn.w).toBeCloseTo(fit === "cover" ? floor.h * 4 : floor.w);
    expect(drawn.h).toBeCloseTo(fit === "contain" ? floor.w / 4 : floor.h);
    expect(scenery.texts.map((t) => t.value)).toEqual(
      expect.arrayContaining(["Piano", "Pit"]),
    );
    frame(1);
  }
  expect(loadBackground).toHaveBeenCalledTimes(3); // Not once per frame.
});

test("frames are complete, repeatable and leave everything else alone", async () => {
  const data = busy(),
    before = structuredClone(data);
  const freeze = (value: object) => {
    Object.values(value).forEach((v) => v && typeof v === "object" && freeze(v));
    Object.freeze(value);
  };
  freeze(data);
  const { frame, scenery } = await prepare(data),
    canvases = layers.length;
  const once = frame(6.3);
  frame(20);
  const again = frame(6.3);
  expect(again.images).toEqual(once.images);
  expect(again.texts).toEqual(once.texts);
  // The opaque scenery replaces whatever was there.
  expect(once.back).toMatchObject({ x: 0, y: 0, alpha: 1 });
  expect(once.back.image).toBe(scenery);
  expect([scenery.width, scenery.height]).toEqual([1280, 720]);
  expect(once.stack).toHaveLength(0);
  expect(once.state().globalAlpha).toBe(0.5);
  expect(layers).toHaveLength(canvases); // Frames allocate no canvases.
  for (const time of [-1, NaN, Infinity]) expect(frame(time).clock).toBe("00:00.0");
  expect(data).toEqual(before);
});
