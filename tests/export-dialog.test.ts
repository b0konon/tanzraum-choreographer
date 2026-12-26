import { setLanguage } from "../src/i18n";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { useEditor } from "../src/editor";
import {
  defaultChoice,
  ExportFields,
  exportOptions,
  exportStatus,
  hasPaths,
  type ExportChoice,
} from "../src/ExportDialog";
import { createExport, exportName } from "../src/exportFiles";
import { sample } from "../src/model";
import { Export } from "../src/Projects";
import { projectFiles } from "../src/storage";

const mocks = vi.hoisted(() => ({
  png: vi.fn(async () => new Blob(["png"])),
  pdf: vi.fn(async () => new Blob(["pdf"])),
}));
vi.mock("../src/formationImage", () => ({ formationPng: mocks.png }));
vi.mock("../src/rehearsalPdf", () => ({ rehearsalPdf: mocks.pdf }));
afterEach(() => void vi.clearAllMocks());

const track = new File(["music"], "song.mp3", { type: "audio/mpeg" });
const source = (index = 0, music: File | null = track) => ({
  data: sample(),
  index,
  track: music,
});
const choose = (change: Partial<ExportChoice>) => ({
  ...defaultChoice,
  ...change,
});
const render = (change: Partial<ExportChoice> = {}, from = source()) =>
  renderToStaticMarkup(
    createElement(ExportFields, {
      source: from,
      choice: choose(change),
      onChange: () => {},
    }),
  );
const input = (html: string, part: string) =>
  html.match(new RegExp(`<input[^>]*${part}[^>]*>`))?.[0];

test("the dialog opens on the editable project and waits for its file", () => {
  Object.assign(useEditor.getInitialState(), source());
  const html = renderToStaticMarkup(createElement(Export));
  expect(input(html, 'value="project"')).toContain("checked");
  expect(input(html, 'id="include"')).not.toContain("checked");
  expect(html).toContain("Include original file · song.mp3");
  expect(html).toMatch(/<button[^>]* id="submit"[^>]*disabled/);
  expect(html).toMatch(/id="exportStatus" role="status"[^>]*>Preparing file…/);
  expect(html).not.toContain("shareFile");
  expect(exportOptions(source(), defaultChoice)).toEqual({
    format: "project",
    track: null,
  });
  expect(exportOptions(source(), choose({ include: true }))).toEqual({
    format: "project",
    track,
  });
});

/** What a control is called and described as. */
const about = (html: string, id: string) =>
  html.match(new RegExp(` id="${id}"[^>]*>([^<]*)`))?.[1];

test("the music choice for a project sits right below it", () => {
  const html = render();
  const order = ['value="project"', 'id="include"', 'value="pdf"'].map((part) => html.indexOf(part));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(order).not.toContain(-1);
  expect(input(html, 'id="include"')).toMatch(/aria-labelledby="includeName" aria-describedby="includeAbout"/);
  expect(about(html, "includeName")).toBe("Include original file · song.mp3");
  expect(about(html, "includeAbout")).toContain("this backup has no music");
  expect(render({}, source(0, null))).not.toContain('id="include"');
});

test("each format and layout says what it leaves out", () => {
  const html = render({ format: "pdf" });
  const says = (value: string) => {
    const id = input(html, `value="${value}"`)!.match(/describedby="([^"]+)"/)![1];
    return about(html, id);
  };
  expect(says("pdf")).toContain("Only the Personal layout has step cues and counts.");
  expect(says("overview")).toContain("No notes, step cues or counts.");
  for (const value of ["detailed", "png"])
    expect(says(value)).toContain("No step cues or counts.");
  for (const value of ["personal", "batch"])
    expect(says(value)).toMatch(/notes, (their )?step cues and counts/);
  expect(says("video")).toBe(
    "Formations in motion with marked counts. No step cues or rehearsal notes. Ends with the final formation.",
  );
});

test("every option is a labelled radio with its own description", () => {
  const html = render({ format: "pdf" });
  const radios = html.match(/<input type="radio"[^>]*>/g)!;
  expect(radios).toHaveLength(8);
  expect(html.match(/<legend>/g)).toHaveLength(2);
  for (const radio of radios)
    for (const name of ["labelledby", "describedby"]) {
      const id = radio.match(new RegExp(`aria-${name}="([^"]+)"`))![1];
      expect(html.split(` id="${id}"`)).toHaveLength(2);
    }
});

test("PDF and PNG never offer or carry music", async () => {
  for (const change of [
    { format: "pdf" },
    { format: "pdf", layout: "personal", focus: 0 },
    { format: "png" },
  ] as const) {
    expect(render({ ...change, include: true })).not.toContain('id="include"');
    const options = exportOptions(source(), choose({ ...change, include: true }));
    expect(options).not.toHaveProperty("track");
    await createExport(sample(), options!);
  }
  expect(JSON.stringify([mocks.pdf.mock.calls, mocks.png.mock.calls])).not.toContain("song");
});

test("a personal PDF needs a dancer, an image doesn't", () => {
  const personal = { format: "pdf", layout: "personal" } as const;
  expect(render(personal)).toMatch(/<select id="exportDancer" required/);
  expect(exportOptions(source(), choose(personal))).toBeNull();
  expect(exportStatus(choose(personal), null, false, false)).toContain("Choose a dancer");
  expect(exportOptions(source(), choose({ ...personal, focus: 3 }))).toEqual({
    ...personal,
    focus: 3,
    paths: true,
  });
  const image = render({ format: "png" }, source(2));
  expect(image).toContain("exportDancer");
  expect(image).not.toContain("required");
  expect(image).toContain("Formation 3 of 6 · <b>Circle</b>");
  expect(exportOptions(source(2), choose({ format: "png" }))).toEqual({
    format: "png",
    index: 2,
    focus: null,
    paths: true,
  });
  // A dancer picked for another format doesn't affect whole-cast layouts.
  for (const layout of ["overview", "detailed"] as const) {
    expect(render({ format: "pdf", layout, focus: 3 })).not.toContain("exportDancer");
    expect(
      exportOptions(source(), choose({ format: "pdf", layout, focus: 3 })),
    ).toMatchObject({ focus: null });
  }
});

test("a personal PDF says how many step cues its dancer gets", () => {
  const personal = { format: "pdf", layout: "personal" } as const,
    from = source(),
    total = from.data.forms.reduce((sum, form) => sum + form.duration, 0);
  from.data.groups = [{ id: "pair", name: "Pair", members: [0, 1] }];
  const cue = { text: "Arms up", start: 1, end: 2 };
  from.data.cues = [
    { ...cue, id: "own", target: { dancer: 0 } },
    { ...cue, id: "group", target: { group: "pair" } },
    // Runs across formations but is still one instruction.
    { ...cue, id: "all", target: "all", end: total },
    // The song may run on after the last formation.
    { ...cue, id: "late", target: "all", start: total + 1, end: total + 2 },
  ];
  const hint = (focus: number | null, data = from) =>
    render({ ...personal, focus }, data).match(/id="exportCues"[^>]*>([^<]*)/)?.[1];
  expect(hint(null)).toBeUndefined();
  expect(hint(0)).toBe("Includes 4 step cues for Mia, their groups or everyone.");
  expect(hint(1)).toContain("Includes 3 step cues for");
  expect(hint(2)).toContain("Includes 2 step cues for");
  from.data.cues.splice(1);
  expect(hint(0)).toBe("Includes 1 step cue for Mia, their groups or everyone.");
  expect(hint(0, source())).toBe("No step cues for Mia.");
  const html = render({ ...personal, focus: 0 }, from);
  expect(html).toContain('<label for="exportDancer">Cue sheet for</label>');
  expect(html).toMatch(/<select id="exportDancer"[^>]*aria-describedby="exportCues"/);
  for (const change of [{ format: "png" }, { format: "pdf", layout: "detailed" }] as const)
    expect(render({ ...change, focus: 0 }, from)).not.toContain("exportCues");
});

test("the paths option is off where there is nothing to draw", () => {
  const png = choose({ format: "png" }),
    pdf = choose({ format: "pdf" });
  expect(hasPaths(source(4), png)).toBe(true);
  expect(hasPaths(source(5), png)).toBe(false);
  expect(hasPaths(source(5), pdf)).toBe(true);
  expect(input(render(png, source(5)), 'id="exportPaths"')).toContain("disabled");
  expect(exportOptions(source(5), png)).toMatchObject({ paths: false });
  const still = source();
  for (const form of still.data.forms) form.travel = 0;
  expect(hasPaths(still, pdf)).toBe(false);
  expect(exportOptions(source(), { ...pdf, paths: false })).toMatchObject({
    paths: false,
  });
});

test("status messages say what is happening and what went wrong", () => {
  const say = (change: Partial<ExportChoice>, size: number | null, failed = false) =>
    exportStatus(choose(change), size, failed, true);
  expect(say({}, 2049)).toBe("Choreography only. Music is excluded. · 3 KB");
  expect(say({ include: true }, 1)).toContain("Share only if you have permission");
  expect(say({ include: true }, null, true)).toContain("Try without music");
  expect(say({}, null, true)).not.toContain("music");
  expect(say({ format: "pdf" }, null)).toBe("Creating PDF…");
  expect(say({ format: "pdf" }, null, true)).toContain("Could not create the PDF");
  expect(say({ format: "png" }, 1)).toContain("Music is never included");
});

test("files get the right type, name and drawing options", async () => {
  const data = sample();
  const pdf = await createExport(data, {
    format: "pdf",
    layout: "personal",
    focus: 0,
    paths: false,
  });
  expect([pdf.name, pdf.type]).toEqual([
    "Midnight Motion - personal - Mia.pdf",
    "application/pdf",
  ]);
  expect(mocks.pdf).toHaveBeenCalledExactlyOnceWith(data, {
    layout: "personal",
    focus: 0,
    paths: false,
  });
  const png = await createExport(data, {
    format: "png",
    index: 1,
    focus: null,
    paths: true,
  });
  expect([png.name, png.type, await png.text()]).toEqual([
    "Midnight Motion - 2 Two Rows.png",
    "image/png",
    "png",
  ]);
  expect(mocks.png).toHaveBeenCalledExactlyOnceWith(data, 1, {
    focus: null,
    paths: true,
  });
});

test("the project file still opens with and without its music", async () => {
  const data = sample();
  for (const music of [null, track]) {
    const file = await createExport(data, { format: "project", track: music });
    expect(file.name).toBe("Midnight Motion.tanzraum");
    const opened = await projectFiles.open(file);
    expect(opened.data).toEqual(data);
    expect(opened.track?.name).toBe(music?.name);
  }
  expect(mocks.pdf).not.toHaveBeenCalled();
  expect(mocks.png).not.toHaveBeenCalled();
});

test("a failed drawing is reported instead of giving a file", async () => {
  mocks.png.mockRejectedValueOnce(Error("no canvas"));
  await expect(
    createExport(sample(), { format: "png", index: 0, focus: null, paths: true }),
  ).rejects.toThrow("no canvas");
});

test("filenames are safe on every device", () => {
  expect(exportName(["a/b\\c:d*e?f\"g<h>i|j"], "pdf")).toBe("a_b_c_d_e_f_g_h_i_j.pdf");
  expect(exportName(["  Tanz\n\tim \u202eMai  ", "Zoë 💃"], "png")).toBe("Tanz im Mai - Zoë 💃.png");
  expect(exportName(["../..secret.. "], "pdf")).toBe("_..secret.pdf");
  expect(exportName(["CON"], "pdf")).toBe("_CON.pdf");
  expect(exportName(["...", "\u0000"], "pdf")).toBe("Tanzraum.pdf");
  const long = exportName(["💃".repeat(500), "ß".repeat(500), "x".repeat(500)], "pdf");
  expect(new TextEncoder().encode(long).length).toBeLessThan(256);
  expect(long).not.toContain("\ufffd");
});

test("German audio choices match the recovery instructions", () => {
  setLanguage("de");
  try {
    expect(render()).toContain("Originaldatei einschließen · song.mp3");
    expect(render({format:"video"})).toContain("Musik einschließen · song.mp3");
  } finally {
    setLanguage("en");
  }
});
