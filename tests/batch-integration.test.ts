import { unzipSync } from "fflate";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createExport, type ExportOptions } from "../src/exportFiles";
import { sample, type Routine, type StepCue } from "../src/model";

// Everything from the export call to the ZIP is real here. Only the browser's
// canvas is replaced. Each page "image" holds the text drawn on that page, so
// a test can read it back out of the PDF it was packed into.
type Batch = Extract<ExportOptions, { format: "batch" }>;
type Drawn = { text: string; color: string };

// The color of the highlighted dancer's own name in a diagram.
const highlight = "#5a35d6";
let canvases = 0;
let encode: (page: Drawn[]) => Blob | null;

function canvas() {
  canvases++;
  let drawn: Drawn[] = [];
  const state: Record<string, unknown> = { font: "10px serif" };
  const methods: Record<string, unknown> = {
    measureText: (text: string) => ({
      width:
        Array.from(text).length *
        Number(/([\d.]+)px/.exec(String(state.font))![1]) *
        0.55,
    }),
    fillText: (text: string) =>
      drawn.push({ text, color: String(state.fillStyle) }),
  };
  const context = new Proxy(state, {
    get: (_, key: string) => methods[key] ?? state[key] ?? (() => {}),
  });
  return {
    width: 0,
    height: 0,
    getContext: () => context,
    toBlob(done: BlobCallback) {
      const page = drawn;
      drawn = [];
      done(encode(page));
    },
  };
}

beforeEach(() => {
  canvases = 0;
  encode = (page) =>
    new Blob(
      [
        new Uint8Array([0xff, 0xd8, 0xff]),
        JSON.stringify(page),
        new Uint8Array([0xff, 0xd9]),
      ],
      { type: "image/jpeg" },
    );
  vi.stubGlobal("document", {
    fonts: { ready: Promise.resolve() },
    createElement: canvas,
  });
});
afterEach(() => vi.unstubAllGlobals());

// Follows the cross-reference table as a PDF reader does, so a wrong offset or
// a damaged page image fails here.
function readPdf(bytes: Uint8Array): Drawn[][] {
  const pdf = Buffer.from(bytes).toString("latin1");
  expect(pdf).toMatch(/^%PDF-1\.4\n/);
  const xref = pdf
    .slice(Number(pdf.match(/startxref\n(\d+)\n%%EOF\n$/)![1]))
    .split("\n");
  expect(xref[0]).toBe("xref");
  const at = (id: number) => {
    const offset = Number(xref[id + 2].slice(0, 10));
    expect(pdf.slice(offset, offset + 12)).toMatch(new RegExp(`^${id} 0 obj`));
    return offset;
  };
  const object = (id: number) =>
    pdf.slice(at(id), pdf.indexOf("endobj", at(id)));
  const pages = object(2);
  const kids = [...pages.match(/\/Kids \[(.*)\]/)![1].matchAll(/(\d+) 0 R/g)];
  expect(pages).toContain(`/Count ${kids.length} `);
  return kids.map(([, page]) => {
    const image = at(Number(object(Number(page)).match(/\/Sheet (\d+) 0 R/)![1])),
      from = pdf.indexOf("stream\n", image) + 7,
      length = Number(pdf.slice(image, from).match(/\/Length (\d+)/)![1]),
      jpeg = Buffer.from(bytes.subarray(from, from + length));
    expect(jpeg.subarray(0, 3).toString("hex")).toBe("ffd8ff");
    expect(jpeg.subarray(-2).toString("hex")).toBe("ffd9");
    expect(pdf.startsWith("\nendstream", from + length)).toBe(true);
    return JSON.parse(jpeg.subarray(3, -2).toString());
  });
}

const run = (data: Routine, change: Partial<Batch> = {}) =>
  createExport(data, { format: "batch", paths: true, indices: [0], ...change });
const unpack = async (file: File) => {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  return Object.entries(files).map(([name, bytes]) => ({ name, bytes }));
};
const words = (pages: Drawn[][]) => pages.flat().map(({ text }) => text);

function routine(): Routine {
  const data = sample();
  const cue = (text: string, target: StepCue["target"]): StepCue => ({
    id: text,
    text,
    start: 1,
    end: 2,
    target,
  });
  data.groups = [{ id: "pair", name: "Pair", members: [0, 2] }];
  data.cues = [
    cue("For-everyone", "all"),
    cue("For-pair", { group: "pair" }),
    ...data.dancers.map((_, dancer) => cue(`Only-${dancer}`, { dancer })),
  ];
  data.forms[0].note = "Révérence 🩰";
  // Dancer 2 alone leaves the stage and comes back.
  data.forms[1].wings = data.dancers.map((_, i) => (i === 2 ? "left" : null));
  return data;
}

test("the whole roster gets one numbered PDF each, in cast order", async () => {
  const data = routine();
  const file = await run(data, { indices: data.dancers.map((_, i) => i) });
  expect(file.type).toBe("application/zip");
  expect(file.name).toMatch(/^Midnight Motion.*\.zip$/);
  const files = await unpack(file);
  expect(files).toHaveLength(data.dancers.length);
  files.forEach(({ name, bytes }, i) => {
    expect(name).toMatch(
      new RegExp(`^0${i + 1}\\b.*${data.dancers[i].name}.*\\.pdf$`),
    );
    const pages = readPdf(bytes);
    expect(pages.length).toBeGreaterThanOrEqual(data.forms.length);
    expect(words(pages)).toContain(`Only-${i}`);
  });
});

test("each PDF holds only its own dancer's cues, moves and highlight", async () => {
  const data = routine(),
    before = structuredClone(data),
    chosen = [5, 0, 2];
  const files = await unpack(await run(data, { indices: chosen }));
  expect(data).toEqual(before);
  // A smaller selection keeps the roster's numbers and order.
  expect(files.map(({ name }) => name.slice(0, 2))).toEqual(["01", "03", "06"]);
  for (const [n, who] of [0, 2, 5].entries()) {
    const pages = readPdf(files[n].bytes),
      text = words(pages),
      { name } = data.dancers[who];
    expect(text.filter((word) => word.startsWith("Only-"))).toEqual([
      `Only-${who}`,
    ]);
    expect(text).toContain("For-everyone");
    expect(text).toContain("Révérence 🩰");
    expect(text.includes("For-pair")).toBe(who !== 5);
    expect(text.some((word) => word.startsWith("Exit to the left wing"))).toBe(
      who === 2,
    );
    for (const page of pages)
      expect(
        page.filter((word) => word.text.startsWith("PERSONAL")),
      ).toMatchObject([{ text: `PERSONAL   /   ${name}` }]);
    // Every diagram highlights this dancer and nobody else. A dancer about to
    // exit is named twice: onstage and in the wing.
    const lit = pages
      .map((page) => page.filter(({ color }) => color === highlight))
      .filter((names) => names.length);
    expect(lit).toHaveLength(data.forms.length);
    expect(new Set(words(lit))).toEqual(new Set([name]));
  }
});

test("packed PDFs are byte for byte the single personal export", async () => {
  const data = routine();
  for (const paths of [true, false]) {
    const files = await unpack(await run(data, { indices: [2, 4], paths }));
    expect(files).toHaveLength(2);
    for (const [n, focus] of [2, 4].entries()) {
      const single = await createExport(data, {
        format: "pdf",
        layout: "personal",
        focus,
        paths,
      });
      expect(
        Buffer.from(files[n].bytes).equals(
          Buffer.from(await single.arrayBuffer()),
        ),
      ).toBe(true);
    }
  }
});

test("dancers with the same or unsafe names keep separate, safe files", async () => {
  const data = routine();
  data.dancers[1].name = data.dancers[0].name;
  data.dancers[2].name = "../Zoë/💃";
  const files = await unpack(await run(data, { indices: [0, 1, 2] }));
  expect(new Set(files.map(({ name }) => name)).size).toBe(3);
  files.forEach(({ name, bytes }, i) => {
    expect(name).not.toMatch(/[\\/]/);
    expect(words(readPdf(bytes))).toContain(`Only-${i}`);
  });
  expect(files[2].name).toContain("Zoë_💃");
});

test("progress counts finished dancers", async () => {
  const seen: number[][] = [];
  await run(routine(), {
    indices: [1, 3, 6],
    onProgress: (...progress) => seen.push([...progress, canvases]),
  });
  // Each report comes before the next dancer's canvas is created.
  expect(seen).toEqual([
    [1, 3, 1],
    [2, 3, 2],
    [3, 3, 3],
  ]);
});

test("canceling stops before the next dancer and gives no file", async () => {
  const cancel = new AbortController(),
    seen: number[] = [];
  await expect(
    run(routine(), {
      indices: [0, 1, 2],
      signal: cancel.signal,
      onProgress: (done) => {
        seen.push(done);
        cancel.abort();
      },
    }),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(seen).toEqual([1]);
  expect(canvases).toBe(1);
  await expect(
    run(routine(), { signal: cancel.signal }),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(canvases).toBe(1);
});

test("one failed dancer gives no partial ZIP and is named", async () => {
  const good = encode;
  encode = (page) => (canvases === 2 ? null : good(page));
  await expect(run(routine(), { indices: [0, 1, 2] })).rejects.toThrow(/Leo/);
  expect(canvases).toBe(2);
});
