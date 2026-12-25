import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  defaultChoice,
  ExportFields,
  exportOptions,
  type ExportChoice,
} from "../src/ExportDialog";
import type { ExportOptions } from "../src/exportFiles";
import { startExport } from "../src/exportJob";
import { sample } from "../src/model";
import { videoLength, VideoProgress, videoStatus } from "../src/VideoFields";

const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("../src/exportFiles", () => ({
  createExport: mocks.create,
  videoSupported: () => true,
}));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  mocks.create.mockReset();
});

const data = sample(),
  track = new File(["music"], "song.mp3", { type: "audio/mpeg" }),
  source = { data, index: 0, track };
const video = (change: Partial<ExportChoice> = {}): ExportChoice => ({
  ...defaultChoice,
  format: "video",
  ...change,
});
const render = (change?: Partial<ExportChoice>, music: File | null = track) =>
  renderToStaticMarkup(
    createElement(ExportFields, {
      source: { ...source, track: music },
      choice: video(change),
      onChange: () => {},
    }),
  );
const checkbox = (html: string) => html.match(/<input[^>]*id="videoMusic"[^>]*>/)?.[0];

test("a video is silent until its own music option is chosen", () => {
  expect(exportOptions(source, video())).toEqual({ format: "video", track: null });
  // Including the file in a project doesn't carry over, in either direction.
  expect(exportOptions(source, video({ include: true }))).toMatchObject({ track: null });
  expect(
    exportOptions(source, video({ format: "project", music: true })),
  ).toEqual({ format: "project", track: null });
  expect(exportOptions(source, video({ music: true }))).toEqual({ format: "video", track });
  expect(
    exportOptions({ ...source, track: null }, video({ music: true })),
  ).toEqual({ format: "video", track: null });
  expect(checkbox(render({ include: true }))).not.toContain("checked");
  expect(checkbox(render({ music: true }))).toContain("checked");
});

test("only the music option is offered, and only with imported music", () => {
  const html = render();
  expect(html).toContain("Include music · song.mp3");
  expect(html).toContain("Without it, the video is silent.");
  // Right below the format, which is the last one.
  expect(html.indexOf('id="videoMusic"')).toBeGreaterThan(html.indexOf('value="video"'));
  expect(html.indexOf('id="videoMusic"')).toBeLessThan(html.indexOf("</fieldset>"));
  expect(html).not.toMatch(/id="include"|exportPaths|exportDancer|exportLayout|batchRoster/);
  const silent = render({ music: true }, null);
  expect(silent).toContain("No music imported");
  expect(silent).toContain("The video will be silent.");
  expect(checkbox(silent)).toContain("disabled");
  expect(checkbox(silent)).not.toContain("checked");
  expect(render({ format: "png" })).not.toContain("videoMusic");
});

test("status covers every step and says whether there is music", () => {
  const about = { supported: true, music: false, total: 64.2 };
  expect(videoStatus("idle", about)).toBe(
    "Takes about 01:05 to record. Keep this tab visible until it's done. Silent. Music is excluded.",
  );
  expect(videoStatus("idle", { ...about, music: true })).toContain("Share only if you have permission");
  expect(videoStatus("running", about)).toContain("Keep this tab visible");
  expect(videoStatus("cancelled", about)).toBe("Cancelled. No video was created.");
  expect(videoStatus("failed", about, 0, "No codec.")).toBe("No video was created. No codec.");
  expect(videoStatus("failed", about)).toContain("Something went wrong.");
  expect(videoStatus("done", about, 2621440)).toBe("Silent. Music is excluded. · 2.5 MB");
  expect(videoStatus("idle", { ...about, supported: false })).toContain("can't record video");
});

test("progress runs to the end of the last formation", () => {
  const total = data.forms.reduce((sum, form) => sum + form.duration, 0);
  expect(videoLength(data)).toBe(total);
  const html = renderToStaticMarkup(
    createElement(VideoProgress, { elapsed: 9.7, total: 65, onCancel: () => {} }),
  );
  expect(html).toMatch(/aria-label="Video recorded" aria-valuetext="00:09 of 01:05" value="9.7" max="65"/);
  expect(html).toContain("cancelExport");
});

type Video = Extract<ExportOptions, { format: "video" }>;
/** Starts a recording that is finished by hand. */
function record() {
  let deliver!: (file: File) => void, fail!: (error: Error) => void;
  mocks.create.mockReturnValueOnce(
    new Promise<File>((resolve, reject) => {
      deliver = resolve;
      fail = reject;
    }),
  );
  const finish = vi.fn(),
    progress = vi.fn(),
    options = exportOptions(source, video({ music: true }))!;
  const cancel = startExport({ data, options }, 0, finish, progress);
  // No timer has run. Browsers only allow sound during the tap itself.
  expect(mocks.create).toHaveBeenCalled();
  const passed = mocks.create.mock.lastCall![1] as Video;
  return { deliver, fail, finish, progress, cancel, passed };
}
const file = new File(["video"], "routine.webm");

test("a recording starts within the tap and reports progress and its file", async () => {
  const job = record();
  expect(job.passed).toMatchObject({ format: "video", track });
  job.passed.onProgress!(1.5, 64);
  expect(job.progress).toHaveBeenCalledExactlyOnceWith(1.5, 64);
  job.deliver(file);
  await vi.runAllTimersAsync();
  expect(job.finish).toHaveBeenCalledExactlyOnceWith({ file });
});

test("nothing arrives from a cancelled recording", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  for (const end of ["deliver", "fail"] as const) {
    const job = record();
    job.cancel();
    expect(job.passed.signal!.aborted).toBe(true);
    job.passed.onProgress!(2, 64);
    if (end === "deliver") job.deliver(file);
    else job.fail(new DOMException("Stopped", "AbortError"));
    await vi.runAllTimersAsync();
    expect(job.progress).not.toHaveBeenCalled();
    expect(job.finish).not.toHaveBeenCalled();
  }
  expect(logged).not.toHaveBeenCalled();
});

test("a failed recording gives its reason", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const job = record();
  job.fail(Error("Video recording failed."));
  await vi.runAllTimersAsync();
  expect(job.finish).toHaveBeenCalledExactlyOnceWith({ error: "Video recording failed." });
});
