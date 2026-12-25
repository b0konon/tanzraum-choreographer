import { afterEach, expect, it, vi } from "vitest";
import { sample } from "../src/model";
import { rehearsalPdf } from "../src/rehearsalPdf";
import { drawFormation } from "../src/formationImage";
import { loadBackground } from "../src/stageBackground";

vi.mock("../src/formationImage", () => ({ drawFormation: vi.fn() }));
vi.mock("../src/stageBackground", () => ({ loadBackground: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function fixture() {
  const pages: string[][] = [];
  let words: string[] = [];
  const ctx = {
    scale: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    fillText(value: string) {
      words.push(value);
    },
    measureText(value: string) {
      return { width: value.length * 7 };
    },
  };
  const canvas = {
    getContext: () => ctx,
    toBlob(done: BlobCallback) {
      pages.push(words);
      words = [];
      done(
        new Blob([new Uint8Array([255, 216, 255, 217])], {
          type: "image/jpeg",
        }),
      );
    },
  };
  vi.stubGlobal("document", {
    fonts: { ready: Promise.resolve() },
    createElement: () => canvas,
  });
  return pages;
}

it("groups four diagrams per A4 overview page with valid byte offsets across binary streams", async () => {
  const pages = fixture();
  const blob = await rehearsalPdf(sample(), {
    layout: "overview",
    focus: null,
    paths: false,
  });
  expect(blob.type).toBe("application/pdf");
  const pdf = new TextDecoder("latin1").decode(await blob.arrayBuffer());
  expect(pdf).toMatch(/^%PDF-1.4/);
  expect(pdf).toContain("/MediaBox [0 0 595.28 841.89] /Count 2");
  const offset = Number(pdf.match(/startxref\n(\d+)\n%%EOF/)![1]);
  const xref = pdf.slice(offset).split("\n");
  expect(xref[0]).toBe("xref");
  for (let id = 1; id < Number(xref[1].split(" ")[1]); id++) {
    const at = Number(xref[id + 2].slice(0, 10));
    expect(pdf.slice(at)).toMatch(new RegExp("^" + id + " 0 obj"));
  }
  expect(pages).toHaveLength(2);
  expect(pages[1]).toContain("Page 2");
  expect(vi.mocked(drawFormation).mock.calls.map((call) => call[2])).toEqual([
    0, 1, 2, 3, 4, 5,
  ]);
});

it("carries long notes onto numbered continuation pages without losing the next formation", async () => {
  const pages = fixture(),
    data = sample();
  data.forms[0].note = "Révérence\n" + "🩰".repeat(2200) + "\nSchluss";
  await rehearsalPdf(data, { layout: "detailed", focus: null, paths: true });
  expect(pages.length).toBeGreaterThan(data.forms.length);
  expect(pages[0]).toContain("Révérence");
  expect(
    pages
      .flat()
      .filter((word) => word.includes("🩰"))
      .join(""),
  ).toBe("🩰".repeat(2200));
  expect(pages.flat()).toContain("Schluss");
  expect(pages.at(-1)).toContain(data.forms.at(-1)!.note);
  expect(drawFormation).toHaveBeenCalledTimes(data.forms.length);
});

it("times the selected dancer's outgoing moves and distinguishes waits and wing changes", async () => {
  const pages = fixture(),
    data = sample();
  data.forms[1].wings = ["right"];
  data.forms[2].wings = ["left"];
  data.forms[2].timings = [[0.25, 0.75]];
  await rehearsalPdf(data, { layout: "personal", focus: 0, paths: true });
  expect(pages).toHaveLength(6);
  expect(pages[0].join(" ")).toContain("Exit to the right wing");
  expect(pages[1].join(" ")).toContain("Stay offstage");
  expect(pages[2].join(" ")).toMatch(
    /Enter from the left wing.*Depart 0:21.75.*Arrive 0:23.25/,
  );
  expect(pages[5].join(" ")).toContain("Hold onstage until 0:48.00");
  for (const call of vi.mocked(drawFormation).mock.calls)
    expect(call[4]).toEqual({ focus: 0, paths: true });
});

it("requires a dancer for a personal export", async () => {
  await expect(
    rehearsalPdf(sample(), { layout: "personal", focus: null, paths: false }),
  ).rejects.toThrow(/dancer/);
});

it("avoids false travel cues for holds, instant changes and final wing waits", async () => {
  const pages = fixture(),
    data = sample();
  data.forms[1].points[0] = data.forms[0].points[0];
  data.forms[1].travel = 0;
  data.forms[5].wings = ["right"];
  await rehearsalPdf(data, { layout: "personal", focus: 0, paths: false });
  expect(pages[0]).toContain("Hold position until 0:08.00");
  expect(pages[1].join(" ")).toContain("Change at 0:16.00");
  expect(pages[5]).toContain("Wait in the right wing until 0:48.00");
  for (const call of vi.mocked(drawFormation).mock.calls)
    expect(call[4]).toEqual({ focus: 0, paths: false });
});

it("distinguishes stationary cubic paths from loops in personal cues", async () => {
  const pages = fixture(),
    data = sample();
  const [a, b, c] = data.forms;
  const point = a.points[0];
  b.points[0] = c.points[0] = point;
  a.controls = [[point, point]];
  b.controls = [[point, [0, 0]]];
  await rehearsalPdf(data, { layout: "personal", focus: 0, paths: true });
  expect(pages[0]).toContain("Hold position until 0:08.00");
  expect(pages[1].join(" ")).toContain("Depart");
});

it("decodes the background once for all pages of every layout", async () => {
  const image = {} as HTMLImageElement,
    data = sample();
  vi.mocked(loadBackground).mockResolvedValue(image);
  fixture();
  await rehearsalPdf(data, { layout: "overview", focus: null, paths: true });
  expect(loadBackground).not.toHaveBeenCalled();
  data.background = { src: "data:", opacity: 0.4, fit: "cover" };
  for (const layout of ["overview", "detailed", "personal"] as const) {
    vi.clearAllMocks();
    const pages = fixture();
    await rehearsalPdf(data, { layout, focus: 0, paths: true });
    expect(pages.length).toBeGreaterThan(1);
    expect(vi.mocked(loadBackground).mock.calls).toEqual([[data.background]]);
    expect(vi.mocked(drawFormation).mock.calls.map((call) => call[5])).toEqual(
      data.forms.map(() => image),
    );
  }
});
