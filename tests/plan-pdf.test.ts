import { afterEach, expect, it, vi } from "vitest";
import { sample, type PlanItem, type RehearsalPlan } from "../src/model";
import { planPdf } from "../src/planPdf";

afterEach(() => vi.unstubAllGlobals());

type Spot = { value: string; x: number; y: number };

function fixture() {
  const pages: { spots: Spot[]; boxes: number[]; ticks: number[] }[] = [];
  let page: (typeof pages)[number] = { spots: [], boxes: [], ticks: [] };
  const ctx = {
    font: "",
    scale() {},
    beginPath() {},
    lineTo() {},
    stroke() {},
    // A checkbox is a 14 pt square. Done ones also get a tick.
    fillRect(_x: number, y: number, w: number, h: number) {
      if (w === 14 && h === 14) page.boxes.push(y + 11);
    },
    moveTo(_x: number, y: number) {
      page.ticks.push(y + 4);
    },
    fillText(value: string, x: number, y: number) {
      page.spots.push({ value, x, y });
    },
    measureText(value: string) {
      return { width: value.length * parseFloat(ctx.font.split(" ")[1]) * 0.6 };
    },
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
    toBlob(done: BlobCallback) {
      pages.push(page);
      page = { spots: [], boxes: [], ticks: [] };
      done(new Blob(["jpeg"], { type: "image/jpeg" }));
    },
  };
  vi.stubGlobal("document", {
    fonts: { ready: Promise.resolve() },
    createElement: () => canvas,
  });
  const words = () => pages.flatMap(({ spots }) => spots.map((s) => s.value));
  return { pages, canvas, words };
}

const plan = (changes: Partial<RehearsalPlan> = {}): RehearsalPlan => ({
  id: "p",
  date: "2026-12-31",
  title: "Clean the chorus",
  notes: "",
  items: [],
  ...changes,
});
const items = (count: number, make: (n: number) => Partial<PlanItem>) =>
  Array.from({ length: count }, (_, n) => ({
    text: `item${n}`,
    done: false,
    ...make(n),
  }));

// Nothing may reach the footer, overlap, run off the page or strand a heading.
function expectClean({ pages }: ReturnType<typeof fixture>) {
  for (const [n, { spots }] of pages.entries()) {
    expect(spots.map((s) => s.value)).toContain(`Page ${n + 1}`);
    const content = spots.filter(({ y }) => y > 50 && y < 809);
    for (const { y } of content) expect(y).toBeLessThanOrEqual(774);
    const baselines = content.map(({ y }) => y);
    expect(new Set(baselines).size).toBe(baselines.length);
    expect(content.at(-1)!.value).not.toMatch(/^(CHECKLIST|NOTES|PROGRESS)/);
  }
}

it("prints the date, titles, progress, song times, checkboxes and notes", async () => {
  const out = fixture(),
    data = sample(),
    session = plan({
      notes: "Bring water\n\nSoft shoes",
      items: [
        { text: "Warm up", done: true },
        { text: "Two Rows", done: false, start: 0, end: 75.5 },
      ],
    });
  const before = structuredClone({ data, session });
  const file = await planPdf(data, session);
  expect(file).toBeInstanceOf(File);
  expect(file.type).toBe("application/pdf");
  expect(file.name).toBe("2026-12-31 - Clean the chorus - Midnight Motion.pdf");
  expect(await file.text()).toMatch(/^%PDF-1.4[^]*\/Count 1 [^]*%%EOF\n$/);
  expect(out.pages).toHaveLength(1);
  const words = out.words().join("|");
  expect(words).toMatch(/Clean the chorus\|Thursday,? 31 December 2026\|Midnight Motion/);
  expect(words).toContain("1 of 2 done|CHECKLIST|Warm up|Two Rows|Song 0:00.00 – 1:15.50");
  expect(words).toMatch(/NOTES\|Bring water\|\|Soft shoes$/);
  const at = (value: string) =>
    out.pages[0].spots.find((spot) => spot.value === value)!.y;
  expect(out.pages[0].boxes).toEqual([at("Warm up"), at("Two Rows")]);
  expect(out.pages[0].ticks).toEqual([at("Warm up")]);
  expect({ data, session }).toEqual(before);
  expect(out.canvas).toMatchObject({ width: 0, height: 0 });
  expectClean(out);
});

it("prints a plan without items or notes", async () => {
  const out = fixture();
  await planPdf(sample(), plan({ notes: " \n" }));
  expect(out.words()).toContain("No checklist items");
  expect(out.words()).not.toContain("CHECKLIST");
  expect(out.words()).not.toContain("NOTES");
  expect(out.pages[0].boxes).toEqual([]);
});

it("wraps long titles in full and shortens only the repeated ones", async () => {
  const out = fixture(),
    title = "W".repeat(100);
  await planPdf(
    { ...sample(), title: "R".repeat(400) },
    plan({ title, items: items(60, () => ({})) }),
  );
  const first = out.pages[0].spots.map((spot) => spot.value);
  expect(first.filter((word) => /^W+$/.test(word)).join("")).toBe(title);
  expect(first.filter((word) => /^R+$/.test(word)).join("")).toBe("R".repeat(400));
  expect(out.pages[1].spots.some(({ value }) => /^W+…$/.test(value))).toBe(true);
  expectClean(out);
});

it("keeps every item whole with its box and time wherever pages end", async () => {
  // Every count shifts where the page ends.
  for (let count = 1; count <= 100; count++) {
    const out = fixture();
    await planPdf(
      sample(),
      plan({
        notes: "First line\nSecond line",
        items: items(count, (n) => ({
          text: n % 3 ? `item${n} ${"slow turn ".repeat(25)}end${n}` : `item${n} end${n}`,
          done: n % 2 === 0,
          ...(n % 4 ? {} : { start: n, end: n + 1 }),
        })),
      }),
    );
    expectClean(out);
    const seen = out.pages.flatMap(({ spots, boxes, ticks }) => {
      const words = spots.map((spot) => spot.value).join(" ").split(" ");
      const starts = spots.filter(({ value }) => /^item/.test(value));
      expect(boxes).toEqual(starts.map(({ y }) => y));
      const numbers = starts.map(({ value }) => parseInt(value.slice(4)));
      expect(ticks).toHaveLength(numbers.filter((n) => n % 2 === 0).length);
      for (const n of numbers) expect(words).toContain(`end${n}`);
      const timed = spots.filter(({ value }) => value.startsWith("Song "));
      expect(timed).toHaveLength(numbers.filter((n) => n % 4 === 0).length);
      return numbers;
    });
    expect(seen).toEqual(Array.from({ length: count }, (_, n) => n));
    const words = out.words();
    expect(words.filter((word) => word === "CHECKLIST")).toHaveLength(1);
    expect(words.join(" ").match(/slow/g) ?? []).toHaveLength(
      25 * seen.filter((n) => n % 3).length,
    );
    const notes = out.pages.find(({ spots }) =>
      spots.some(({ value }) => value === "NOTES"),
    )!;
    expect(notes.spots.map((spot) => spot.value)).toEqual(
      expect.arrayContaining(["First line", "Second line"]),
    );
  }
});

it("continues notes and an item taller than a page without losing lines", async () => {
  const out = fixture(),
    tall = Array.from({ length: 75 }, (_, n) => `l${n}`),
    notes = Array.from({ length: 300 }, (_, n) => `n${n}`);
  await planPdf(
    sample(),
    plan({
      notes: notes.join("\n") + "\n" + "🩰".repeat(700),
      items: [
        { text: tall.join("\n"), done: true, start: 1, end: 2 },
        { text: "After", done: false },
      ],
    }),
  );
  const words = out.words();
  expect(words.filter((word) => /^l\d+$/.test(word))).toEqual(tall);
  expect(words.filter((word) => /^n\d+$/.test(word))).toEqual(notes);
  expect(words.filter((word) => word.includes("🩰")).join("")).toBe("🩰".repeat(700));
  expect(words).toContain("After");
  expect(words).toContain("NOTES   /   CONTINUED");
  expect(out.pages.flatMap(({ boxes }) => boxes)).toHaveLength(2);
  expectClean(out);
});

it("releases the canvas when a page can't be encoded", async () => {
  const { canvas } = fixture();
  canvas.toBlob = (done) => done(null);
  await expect(planPdf(sample(), plan())).rejects.toThrow(/encode/);
  expect(canvas).toMatchObject({ width: 0, height: 0 });
});
