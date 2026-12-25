import { routineRevision } from "../src/routineRevision";
import { afterEach, expect, it, vi } from "vitest";
import { sample, type StepCue } from "../src/model";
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
  const places: { value: string; x: number; y: number }[][] = [];
  let words: string[] = [];
  let spots: { value: string; x: number; y: number }[] = [];
  const ctx = {
    scale: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    fillText(value: string, x: number, y: number) {
      words.push(value);
      spots.push({ value, x, y });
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
      places.push(spots);
      spots = [];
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
  return Object.assign(pages, { places });
}

function step(
  text: string,
  start: number,
  end: number,
  target: StepCue["target"] = "all",
): StepCue {
  return { id: text, text, start, end, target };
}

// Nothing may reach the footer or share a baseline in the same column.
function expectClean({ places }: ReturnType<typeof fixture>) {
  for (const page of places) {
    const content = page.filter(({ y }) => y > 100 && y < 809);
    for (const { y } of content) expect(y).toBeLessThanOrEqual(774);
    const spots = content.map(({ x, y }) => `${x} ${y}`);
    expect(new Set(spots).size).toBe(spots.length);
    // A heading is never the last thing on its page.
    expect(content.at(-1)!.value).not.toMatch(
      /^(STEP CUES|MARKED COUNTS|REHEARSAL NOTES)/,
    );
  }
}

it("groups four diagrams per A4 overview page with valid byte offsets across binary streams", async () => {
  const pages = fixture();
  const blob = await rehearsalPdf(sample(), {
    layout: "overview",
    focus: null,
    paths: false,
  });
  for (const page of pages) expect(page).toContain(routineRevision(sample()));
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

it("lists the dancer's own, group and full-cast steps under each formation they touch", async () => {
  const pages = fixture(),
    data = sample();
  data.groups = [{ id: "g", name: "Back row", members: [0, 2] }];
  data.cues = [
    step("Turn", 1.25, 3),
    step("Reach", 7, 9.5, { group: "g" }),
    step("Not yours", 1, 2, { dancer: 1 }),
    step("Bow", 8, 10, { dancer: 0 }),
  ];
  data.forms[0].note = "Soft knees";
  await rehearsalPdf(data, { layout: "personal", focus: 0, paths: true });
  const first = pages[0].join("|");
  expect(first).toMatch(
    /STEP CUES\|0:01.25 – 0:03.00\|Everyone\|Turn\|0:07.00 – 0:09.50\|Back row\|Reach/,
  );
  expect(first).not.toContain("From previous formation");
  expect(first).toContain("Depart");
  const second = pages.find((page) => page.includes("Bow"))!.join("|");
  expect(second).toContain(
    `0:07.00 – 0:09.50|From previous formation|Back row|Reach|0:08.00 – 0:10.00|${data.dancers[0].name}|Bow`,
  );
  expect(pages.flat()).toContain("Soft knees");
  expect(pages.flat()).not.toContain("Not yours");
  expect(pages.flat().filter((word) => word === "STEP CUES")).toHaveLength(2);
  expect(drawFormation).toHaveBeenCalledTimes(data.forms.length);
  expectClean(pages);
});

it("does not mark a cue as continuing when decimal durations add up unevenly", async () => {
  const pages = fixture(),
    data = sample();
  data.forms.length = 3;
  data.forms.forEach((form, i) => {
    form.duration = [0.1, 0.2, 1][i];
    form.travel = 0;
  });
  // 0.1 + 0.2 lands just past 0.3.
  data.cues = [step("Before", 0.1, 0.3), step("Land", 0.3, 0.6)];
  await rehearsalPdf(data, { layout: "personal", focus: 0, paths: false });
  expect(pages.flat()).not.toContain("From previous formation");
  expect(pages.flat().filter((word) => word === "Land")).toHaveLength(1);
  expect(pages.flat().filter((word) => word === "Before")).toHaveLength(1);
});

it("keeps cues that play after the final formation", async () => {
  const pages = fixture(),
    data = sample();
  data.cues = [step("Hold the pose", 50, 52)];
  await rehearsalPdf(data, { layout: "personal", focus: 0, paths: false });
  expect(pages).toHaveLength(6);
  expect(pages[5].join("|")).toContain(
    "0:50.00 – 0:52.00|After final formation|Everyone|Hold the pose",
  );
});

it("moves whole cues to the next page and leaves no heading behind", async () => {
  const text = (n: number) => `cue${n} ` + "slow turn ".repeat(28) + `end${n}`;
  // Every count shifts where the page ends.
  for (let count = 1; count <= 16; count++) {
    const pages = fixture(),
      data = sample();
    data.forms.length = 1;
    data.forms[0].note = "First line\nSecond line";
    data.cues = Array.from({ length: count }, (_, n) =>
      step(n % 3 ? text(n) : `cue${n} end${n}`, n / 4, n / 4 + 0.5),
    );
    await rehearsalPdf(data, { layout: "personal", focus: 0, paths: false });
    expectClean(pages);
    for (let n = 0; n < count; n++) {
      const on = pages.filter((page) =>
        page.some((word) => word.split(" ").includes(`cue${n}`)),
      );
      expect(on).toHaveLength(1);
      expect(on[0].join(" ").split(" ")).toContain(`end${n}`);
    }
    const flat = pages.flat();
    expect(flat.filter((word) => word === "STEP CUES")).toHaveLength(1);
    expect(flat.join(" ").match(/slow/g) ?? []).toHaveLength(
      28 * data.cues.filter((_, n) => n % 3).length,
    );
    const notes = pages.find((page) => page.includes("REHEARSAL NOTES"))!;
    expect(notes).toContain("First line");
    expect(notes).toContain("Second line");
  }
});

it("splits only a cue taller than a page, repeating its time", async () => {
  const pages = fixture(),
    data = sample();
  data.forms.length = 1;
  data.forms[0].note = "";
  const lines = Array.from({ length: 80 }, (_, i) => `l${i}`);
  data.cues = [step(lines.join("\n"), 1, 2), step("After", 2, 3)];
  await rehearsalPdf(data, { layout: "personal", focus: 0, paths: false });
  expect(pages).toHaveLength(4);
  expect(pages.flat().filter((word) => /^l\d+$/.test(word))).toEqual(lines);
  for (const page of pages.slice(1)) expect(page).toContain("0:01.00 – 0:02.00");
  expect(pages[3]).toContain("After");
  expect(pages.flat()).not.toContain("REHEARSAL NOTES");
  expectClean(pages);
});

it("updates only the shared revision when the layout or dancer excludes a cue", async () => {
  const data = sample();
  data.forms[1].note = "";
  const cues = [step("Turn", 1, 3, { dancer: 1 })];
  for (const layout of ["overview", "detailed", "personal"] as const) {
    const before = fixture();
    await rehearsalPdf(data, { layout, focus: 0, paths: true });
    const after = fixture();
    await rehearsalPdf({ ...data, cues }, { layout, focus: 0, paths: true });
    const revision = routineRevision({ ...data, cues });
    expect(revision).not.toBe(routineRevision(data));
    expect(after.places).toEqual(
      before.places.map(page => page.map(spot =>
        spot.value === routineRevision(data) ? { ...spot, value: revision } : spot,
      )),
    );
    if (layout !== "overview")
      expect(after[1]).toContain("REHEARSAL NOTES");
  }
});

it("prints only recorded counts and relates each step to its last mark in batch PDFs", async () => {
  const { batchPdf } = await import("../src/batchPdf");
  const pages = fixture(),
    data = sample();
  data.forms.length = 2;
  data.counts = [
    { id: "a", time: 1, count: 2, note: "Lift chin" },
    { id: "b", time: 8, count: 7 },
    { id: "c", time: 18, count: 1 },
  ];
  data.cues = [step("Before", 0, 1), step("Turn", 6, 9), step("Land", 8, 10)];
  await batchPdf(data, { format: "batch", indices: [0, 1], paths: false });
  const words = pages.flat();
  expect(words.filter((word) => word.includes(" · Count "))).toEqual(
    Array(2)
      .fill(["0:01.00 · Count 2", "0:08.00 · Count 7", "0:18.00 · Count 1"])
      .flat(),
  );
  expect(words.filter((word) => word === "Lift chin")).toHaveLength(2);
  expect(words.join("|")).toContain("0:00.00 – 0:01.00|Everyone|Before");
  expect(words.join("|")).toContain(
    "From previous formation|Last mark: 2 at 0:01.00|Everyone|Turn",
  );
  expect(words.join("|")).toContain("Last mark: 7 at 0:08.00|Everyone|Land");
  expectClean(pages);
});

it("paginates dense count notes before formation notes without dropping lines", async () => {
  const pages = fixture(),
    data = sample();
  data.forms.length = 1;
  data.forms[0].note = "Finish together";
  data.counts = Array.from({ length: 60 }, (_, i) => ({
    id: String(i),
    time: i / 10,
    count: 4,
    note: `mark${i}\nsecond line`,
  }));
  await rehearsalPdf(data, { layout: "personal", focus: 0, paths: false });
  expect(pages.length).toBeGreaterThan(3);
  expect(pages.flat().filter((word) => word.startsWith("mark"))).toEqual(
    data.counts.map((_, i) => `mark${i}`),
  );
  expect(pages.flat().filter((word) => word === "second line")).toHaveLength(
    60,
  );
  expect(pages.at(-1)).toContain("Finish together");
  expectClean(pages);
});

it("prints German labels without translating the dancer's content", async () => {
  const { setLanguage } = await import("../src/i18n");
  const pages = fixture();
  const data = sample();
  data.cues = [step("Turn", 0, 1)];
  data.counts = [{ id: "c", count: 1, time: 0, note: "Hold" }];
  setLanguage("de");
  try {
    await rehearsalPdf(data, { layout: "personal", focus: 0, paths: true });
    expect(pages.flat()).toEqual(expect.arrayContaining([
      "SCHRITTANWEISUNGEN", "ZÄHLZEITEN", "Alle", "Turn", "Hold", "Seite 1",
    ]));
    expectClean(pages);
  } finally {
    setLanguage("en");
  }
});
