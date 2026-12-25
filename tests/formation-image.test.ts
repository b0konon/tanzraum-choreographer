import { afterEach, expect, test, vi } from "vitest";
import { graphemes, printable, textOn, wrapText } from "../src/canvasText";
import { drawFormation, formationPng } from "../src/formationImage";
import { sample, type Point, type Routine } from "../src/model";
import { pathPoint } from "../src/paths";
import { loadBackground } from "../src/stageBackground";
import { setWing } from "../src/wings";

vi.mock("../src/stageBackground", () => ({ loadBackground: vi.fn() }));

type Text = { value: string; x: number; y: number; w: number; size: number; color: string };
type Rect = { x: number; y: number; w: number; h: number };
type Shape = { points: Point[]; color: string };

// Records what is drawn. Each character is 0.55 em wide.
function recorder() {
  const texts: Text[] = [],
    rects: Rect[] = [],
    discs: { x: number; y: number; r: number; color: string }[] = [],
    lines: Shape[] = [],
    clips: Rect[] = [],
    fills: (Rect & { before: number })[] = [],
    images: (Rect & { image: unknown; alpha: unknown; clip: Rect; before: number })[] = [],
    stack: object[] = [];
  let state: Record<string, unknown> = { font: "10px serif", globalAlpha: 0.5 },
    path: Point[] = [],
    arc: { x: number; y: number; r: number } | null = null,
    rect: Rect | null = null,
    ellipse: Rect | null = null;
  const size = () => Number(/([\d.]+)px/.exec(String(state.font))![1]);
  const measure = (value: string) => Array.from(value).length * size() * 0.55;
  const methods: Record<string, unknown> = {
    save: () => stack.push({ ...state }),
    restore: () => (state = stack.pop() as typeof state),
    beginPath: () => ((path = []), (arc = null), (rect = null), (ellipse = null)),
    rect: (x: number, y: number, w: number, h: number) => (rect = { x, y, w, h }),
    clip: () => clips.push((rect ?? ellipse)!),
    moveTo: (x: number, y: number) => path.push([x, y]),
    lineTo: (x: number, y: number) => path.push([x, y]),
    arc: (x: number, y: number, r: number) => (arc = { x, y, r }),
    closePath() {},
    ellipse: (x: number, y: number, rx: number, ry: number) =>
      (ellipse = { x: x - rx, y: y - ry, w: 2 * rx, h: 2 * ry }),
    setLineDash() {},
    drawImage: (image: unknown, x: number, y: number, w: number, h: number) =>
      images.push({
        image, x, y, w, h,
        alpha: state.globalAlpha,
        clip: clips.at(-1)!,
        before: lines.length + fills.length + discs.length + texts.length,
      }),
    fillRect() {},
    strokeText() {},
    scale: (x: number) => (state.scaled = x),
    fill: () => {
      if (arc) discs.push({ ...arc, color: String(state.fillStyle) });
      const area = rect ?? ellipse;
      if (area) fills.push({ ...area, before: discs.length });
    },
    stroke: () =>
      !arc && lines.push({ points: path, color: String(state.strokeStyle) }),
    strokeRect: (x: number, y: number, w: number, h: number) =>
      rects.push({ x, y, w, h }),
    measureText: (value: string) => ({ width: measure(value) }),
    fillText: (value: string, x: number, y: number) => {
      const w = measure(value),
        shift = { left: 0.5, right: -0.5 }[String(state.textAlign)] ?? 0;
      texts.push({
        value,
        x: x + shift * w,
        y,
        w,
        size: size(),
        color: String(state.fillStyle),
      });
    },
  };
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get: (_, key) => methods[String(key)] ?? state[String(key)],
    set: (_, key, value) => ((state[String(key)] = value), true),
  });
  return { ctx, texts, rects, discs, lines, clips, fills, images, stack, state: () => state };
}

const box = { x: 30, y: 50, width: 1200, height: 800 };
function draw(
  data: Routine,
  options: Partial<Parameters<typeof drawFormation>[4]> = {},
  index = 0,
  area = box,
  image?: HTMLImageElement,
) {
  const log = recorder();
  drawFormation(log.ctx, data, index, area, { focus: null, paths: false, ...options }, image);
  return log;
}
// The floor is the first rectangle, before any wings.
const at = ({ x, y, w, h }: Rect, [a, b]: Point) => [x + (a / 100) * w, y + (b / 100) * h];
const values = (log: { texts: Text[] }) => log.texts.map((t) => t.value);
const named = (log: { texts: Text[] }, name: string) =>
  log.texts.filter((t) => t.value === name);
function contained({ texts, rects, discs }: ReturnType<typeof draw>, area = box) {
  const inside = (l: number, t: number, r: number, b: number) =>
    l >= area.x - 0.01 &&
    t >= area.y - 0.01 &&
    r <= area.x + area.width + 0.01 &&
    b <= area.y + area.height + 0.01;
  return (
    texts.every(({ x, y, w, size }) =>
      inside(x - w / 2, y - size / 2, x + w / 2, y + size / 2),
    ) &&
    rects.every(({ x, y, w, h }) => inside(x, y, x + w, y + h)) &&
    discs.every(({ x, y, r }) => inside(x - r, y - r, x + r, y + r))
  );
}
function winged() {
  const data = sample(),
    [from, to] = data.forms;
  // Mia enters, Leo leaves, Zoe crosses backstage, Finn stays off.
  setWing(from, [0, 2, 3], "left");
  setWing(to, [1, 2], "right");
  setWing(to, [3], "left");
  return data;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test("the floor keeps its proportions and orientation", () => {
  for (const [width, depth] of [[10, 7], [4, 12], [30, 5]]) {
    const data = sample();
    data.stage = { width, depth, speed: 2, spacing: 0.8 };
    const log = draw(data),
      [floor] = log.rects;
    expect(floor.w / floor.h).toBeCloseTo(width / depth);
    data.forms[0].points.forEach((point, i) => {
      const [x, y] = at(floor, point);
      expect(log.discs[i].x).toBeCloseTo(x);
      expect(log.discs[i].y).toBeCloseTo(y);
    });
    expect(named(log, "BACKSTAGE")[0].y).toBeLessThan(floor.y);
    expect(named(log, "AUDIENCE")[0].y).toBeGreaterThan(floor.y + floor.h);
  }
});

test("everything stays inside the box, at any shape", () => {
  const data = winged();
  data.dancers[4].name = "Maximiliane-Charlotte von Hohenberg";
  data.forms[0].points[4] = [100, 100];
  data.forms[0].points[5] = [0, 0];
  data.forms[0].facing = data.dancers.map(() => 180);
  for (const [width, height] of [[1200, 800], [400, 900], [1600, 300], [90, 60]])
    for (const paths of [true, false]) {
      const area = { x: 30, y: 50, width, height },
        log = draw(data, { paths, focus: 4 }, 0, area);
      expect(log.clips).toEqual([{ x: 30, y: 50, w: width, h: height }]);
      expect(contained(log, area)).toBe(true);
    }
});

test("the context is left as it was, even after an error", () => {
  const log = draw(winged(), { paths: true });
  expect(log.stack).toEqual([]);
  expect(log.state()).toEqual({ font: "10px serif", globalAlpha: 0.5 });
  const broken = recorder();
  expect(() =>
    drawFormation(broken.ctx, sample(), 99, box, { focus: null, paths: false }),
  ).toThrow();
  expect(broken.stack).toEqual([]);
});

test("names are complete and don't cover each other", () => {
  const data = sample();
  data.dancers = Array.from({ length: 24 }, (_, i) => ({
    name: `Dancer ${i + 1}`,
    color: "#875beb",
  }));
  data.forms = [
    {
      ...data.forms[0],
      points: data.dancers.map((_, i): Point => [6 + (i % 8) * 12.5, 15 + Math.floor(i / 8) * 35]),
    },
  ];
  const { texts } = draw(data),
    labels = texts.filter((t) => t.value.startsWith("Dancer"));
  expect(labels.map((t) => t.value).sort()).toEqual(
    data.dancers.map((d) => d.name).sort(),
  );
  labels.forEach((a, i) => {
    for (const b of labels.slice(i + 1))
      expect(
        Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= a.size,
      ).toBe(true);
  });
});

test("wings list waiting dancers, entrances and exits", () => {
  const log = draw(winged()),
    [floor, left, right] = log.rects;
  const side = (name: string) =>
    named(log, name).map(({ x }) =>
      x < left.x + left.w ? "left" : x > right.x ? "right" : "floor",
    );
  expect(left.x + left.w).toBeLessThan(floor.x);
  expect(right.x).toBeGreaterThan(floor.x + floor.w);
  expect(side("Mia")).toEqual(["left"]);
  expect(side("Leo").sort()).toEqual(["floor", "right"]);
  expect(side("Zoe")).toEqual(["left"]);
  expect(side("Finn")).toEqual(["left"]);
  expect(named(log, "enters")).toHaveLength(1);
  expect(named(log, "exits")).toHaveLength(1);
  expect(values(log).join(" ")).toContain("to right wing");
  // Later formations keep the wings, so the floor doesn't change size.
  expect(draw(winged(), {}, 4).rects[0]).toEqual(floor);
  expect(draw(sample()).rects).toHaveLength(1);
});

test("short names stay whole on a narrow stage", () => {
  const data = winged();
  data.stage = { width: 1, depth: 12, speed: 2, spacing: 0.8 };
  const log = draw(data, { paths: true });
  for (const { name } of data.dancers) expect(values(log)).toContain(name);
  expect(contained(log)).toBe(true);
});

test("a full wing still fits", () => {
  const data = sample();
  data.dancers = Array.from({ length: 40 }, (_, i) => ({
    name: `Alexandra ${i}`,
    color: "#159e99",
  }));
  data.forms = data.forms.slice(0, 2).map((form, i) => ({
    ...form,
    points: data.dancers.map((): Point => [50, 50]),
    wings: data.dancers.map(() => (i ? null : ("left" as const))),
  }));
  const log = draw(data, { paths: true });
  expect(contained(log)).toBe(true);
  expect(named(log, "enters")).toHaveLength(40);
});

test("paths follow their curves and are optional", () => {
  const data = winged(),
    [from, to] = data.forms;
  from.points[4] = [10, 90];
  to.points[4] = [90, 90];
  to.points[5] = [...from.points[5]];
  from.controls = from.points.map((_, i) => (i === 4 ? [50, 10] : null));
  // Paths are the only long lines with many points.
  const routes = (options: object, index = 0) =>
    draw(data, options, index).lines.filter(
      ({ points, color }) => points.length > 20 && color !== "#ffffff" && color !== "#c3c5d4",
    );
  expect(routes({ paths: false })).toEqual([]);
  // Noah holds still. Zoe and Finn stay backstage.
  expect(routes({ paths: true })).toHaveLength(5);
  expect(routes({ paths: true }, 5)).toEqual([]);
  const [floor] = draw(data, { paths: true }).rects,
    [x, y] = at(floor, [50, 50]);
  expect(
    routes({ paths: true }).some(({ points }) =>
      points.some(([a, b]) => Math.hypot(a - x, b - y) < 3),
    ),
  ).toBe(true);
});

test("exported S-curves bend both ways", () => {
  const data = winged(),
    [from, to] = data.forms;
  from.points[4] = [10, 50];
  to.points[4] = [90, 50];
  from.controls = from.points.map((_, i) =>
    i === 4 ? [[40, 5], [60, 95]] : null,
  );
  const log = draw(data, { paths: true }),
    [floor] = log.rects;
  for (const t of [0.3, 0.7]) {
    const [x, y] = at(floor, pathPoint([10, 50], [90, 50], from.controls![4], t));
    expect(
      log.lines.some(({ points }) =>
        points.some(([a, b]) => Math.hypot(a - x, b - y) < 3),
      ),
    ).toBe(true);
  }
});

test("a highlighted dancer stands out from the rest", () => {
  const data = sample(),
    normal = draw(data),
    log = draw(data, { focus: 3 });
  const color = (l: typeof log, name: string) => named(l, name)[0].color;
  expect(color(log, "Finn")).not.toBe(color(normal, "Finn"));
  expect(color(log, "Mia")).not.toBe(color(log, "Finn"));
  expect(log.discs.some((d) => d.color === data.dancers[0].color)).toBe(false);
  expect(log.discs.some((d) => d.color === data.dancers[3].color)).toBe(true);
  // The chosen dancer may have left the roster.
  expect(draw(data, { focus: 80 }).texts).toEqual(normal.texts);
});

test("text wraps without breaking characters or losing words", () => {
  const { ctx } = recorder();
  ctx.font = "10px x";
  expect(wrapText(ctx, "one two three\n\nfour", 45)).toEqual({
    lines: ["one two", "three", "", "four"],
    clipped: false,
  });
  expect(wrapText(ctx, "Anna-Lena", 30).lines).toEqual(["Anna-", "Lena"]);
  expect(wrapText(ctx, "真夜中の動き", 17).lines).toEqual(["真夜中", "の動き"]);
  expect(wrapText(ctx, "abcdefgh", 22, 1)).toEqual({ lines: ["abc…"], clipped: true });
  expect(graphemes("👩‍🎤é")).toEqual(["👩‍🎤", "é"]);
});

test("pale colors stay visible on paper", () => {
  expect(printable("#ffff00")).not.toBe("#ffff00");
  expect(printable("#000000")).toBe("#000000");
  expect(textOn("#000000")).toBe("#ffffff");
  expect(textOn("#ffee55")).not.toBe("#ffffff");
});

function stubCanvas(blob: Blob | null) {
  const log = recorder(),
    sizes: number[][] = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => log.ctx,
    toBlob(done: (blob: Blob | null) => void, type: string) {
      expect(type).toBe("image/png");
      sizes.push([canvas.width, canvas.height]);
      done(blob);
    },
  };
  vi.stubGlobal("document", {
    fonts: { ready: Promise.resolve() },
    createElement: () => canvas,
  });
  return { log, sizes };
}

test("the PNG names the project, formation, time and note", async () => {
  const blob = new Blob(["x"], { type: "image/png" }),
    { log, sizes } = stubCanvas(blob),
    data = sample();
  data.title = "Nachtmusik 夜";
  data.forms[0].duration = 8.25;
  expect(await formationPng(data, 1, { focus: 2, paths: true })).toBe(blob);
  const all = values(log).join("\n");
  expect(all).toContain("Nachtmusik 夜");
  expect(all).toContain("Two Rows");
  expect(all).toContain("00:08.25–00:16.25");
  expect(all).toContain("Hold 5 s, move 3 s");
  expect(all).toContain("Highlighted: Zoe");
  expect(all).toContain("Front row turns, back row waits.");
  expect(all).toContain("AUDIENCE");
  expect(sizes[0][0]).toBe(2400);
});

test("long notes stay whole within the canvas limits", async () => {
  const { log, sizes } = stubCanvas(new Blob()),
    data = sample();
  data.forms[0].note = Array.from({ length: 3000 }, (_, i) => "w" + i).join(" ");
  await formationPng(data, 0, { focus: null, paths: false });
  const [[width, height]] = sizes;
  expect(width * height).toBeLessThanOrEqual(16e6);
  expect(height).toBeLessThanOrEqual(8000);
  expect(values(log).join(" ")).toContain("w2999");
});

test("a failed export is reported", async () => {
  stubCanvas(null);
  await expect(
    formationPng(sample(), 0, { focus: null, paths: false }),
  ).rejects.toThrow("Unable to create the image.");
});

function furnished() {
  const data = winged();
  const object = { kind: "prop", shape: "rect", width: 20, height: 20 } as const;
  data.obstacles = [
    { ...object, id: "a", name: "Piano", x: 30, y: 40 },
    { ...object, id: "b", name: "Pit", kind: "zone", shape: "ellipse", x: 90, y: 90 },
    { ...object, id: "c", name: "Pole", x: 1, y: 99, width: 2, height: 2 },
  ];
  return data;
}

test("props and zones are drawn to scale, below every dancer", () => {
  const log = draw(furnished()),
    [floor] = log.rects;
  const [left, top] = at(floor, [20, 30]);
  expect(log.fills[0].before).toBe(0);
  expect(log.fills[0].x).toBeCloseTo(left);
  expect(log.fills[0].y).toBeCloseTo(top);
  expect(log.fills[0].w).toBeCloseTo(floor.w * 0.2);
  expect(log.fills[0].h).toBeCloseTo(floor.h * 0.2);
  // The box, the floor, then the hatched ellipse.
  expect(log.clips[1]).toEqual(floor);
  expect(log.clips[2].x).toBeCloseTo(at(floor, [80, 80])[0]);
  expect(log.stack).toEqual([]);
  // The floor keeps the size it has without them.
  expect(floor).toEqual(draw(winged()).rects[0]);
});

test("object names stay on the floor, clear of markers and other names", () => {
  for (const [width, height] of [[1200, 800], [400, 900], [252, 243]]) {
    const area = { x: 30, y: 50, width, height },
      log = draw(furnished(), {}, 0, area),
      [floor] = log.rects;
    expect(contained(log, area)).toBe(true);
    for (const name of ["Piano", "Pit", "Pole"]) {
      const [label] = named(log, name);
      expect(label.x - label.w / 2).toBeGreaterThanOrEqual(floor.x - 0.01);
      expect(label.x + label.w / 2).toBeLessThanOrEqual(floor.x + floor.w + 0.01);
      expect(label.y + label.size / 2).toBeLessThanOrEqual(floor.y + floor.h + 0.01);
      for (const other of log.texts)
        if (other !== label)
          expect(
            Math.abs(other.x - label.x) >= (other.w + label.w) / 2 - 0.01 ||
              Math.abs(other.y - label.y) >= (other.size + label.size) / 2 - 0.01,
          ).toBe(true);
    }
  }
});

test("a long object name is shortened, even in a tiny diagram", () => {
  const data = furnished();
  data.obstacles![2].name = "Unreasonably long scaffolding tower ".repeat(3);
  expect(values(draw(data)).some((v) => v.startsWith("Unreas") || v.endsWith("…"))).toBe(true);
  for (const [width, height] of [[1200, 800], [90, 60], [1600, 300]]) {
    const area = { x: 30, y: 50, width, height };
    expect(contained(draw(data, { paths: true }, 0, area), area)).toBe(true);
  }
});

const picture = (naturalWidth: number, naturalHeight: number) =>
  ({ naturalWidth, naturalHeight }) as HTMLImageElement;
const backed = (fit: "contain" | "cover" | "fill") => ({
  ...furnished(),
  background: { src: "data:", opacity: 0.35, fit },
});

test("the background is centered, fitted and clipped to the floor, below everything", () => {
  const plain = draw(furnished(), { paths: true });
  for (const [iw, ih] of [[400, 100], [100, 400]])
    for (const fit of ["contain", "cover", "fill"] as const) {
      const image = picture(iw, ih),
        log = draw(backed(fit), { paths: true }, 0, box, image),
        [floor] = log.rects,
        [drawn] = log.images;
      expect(log.images).toHaveLength(1);
      expect(drawn).toMatchObject({ image, alpha: 0.35, clip: floor, before: 0 });
      expect(drawn.x + drawn.w / 2).toBeCloseTo(floor.x + floor.w / 2);
      expect(drawn.y + drawn.h / 2).toBeCloseTo(floor.y + floor.h / 2);
      const ratios = [drawn.w / floor.w, drawn.h / floor.h];
      if (fit === "fill") expect(ratios).toEqual([1, 1]);
      else {
        expect(drawn.w / drawn.h).toBeCloseTo(iw / ih);
        expect(Math[fit === "cover" ? "min" : "max"](...ratios)).toBeCloseTo(1);
      }
      // Nothing else moves, and the opacity doesn't carry over.
      expect(log.texts).toEqual(plain.texts);
      expect(log.discs).toEqual(plain.discs);
      expect(log.stack).toEqual([]);
      expect(log.state()).toEqual({ font: "10px serif", globalAlpha: 0.5 });
    }
});

test("the PNG includes the background, or fails when it can't be read", async () => {
  const { log } = stubCanvas(new Blob()),
    options = { focus: null, paths: false },
    image = picture(400, 100);
  await formationPng(furnished(), 0, options);
  expect(loadBackground).not.toHaveBeenCalled();
  expect(log.images).toEqual([]);
  vi.mocked(loadBackground).mockResolvedValueOnce(image);
  const data = backed("cover");
  await formationPng(data, 0, options);
  expect(vi.mocked(loadBackground).mock.calls).toEqual([[data.background]]);
  expect(log.images.map((i) => i.image)).toEqual([image]);
  vi.mocked(loadBackground).mockRejectedValueOnce(Error("Invalid"));
  await expect(formationPng(data, 0, options)).rejects.toThrow("Invalid");
});
