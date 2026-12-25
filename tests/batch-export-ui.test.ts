import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  batchIndices,
  BatchProgress,
  BatchRoster,
  batchStatus,
} from "../src/BatchExport";
import {
  defaultChoice,
  ExportFields,
  exportOptions,
  type ExportChoice,
} from "../src/ExportDialog";
import type { ExportOptions } from "../src/exportFiles";
import { startExport } from "../src/exportJob";
import { sample } from "../src/model";

const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("../src/exportFiles", () => ({ createExport: mocks.create }));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  mocks.create.mockReset();
});

const data = sample(),
  everyone = data.dancers.map((_, i) => i),
  source = { data, index: 0, track: null };
const batch = (change: Partial<ExportChoice> = {}): ExportChoice => ({
  ...defaultChoice,
  format: "batch",
  ...change,
});
const render = (change?: Partial<ExportChoice>) =>
  renderToStaticMarkup(
    createElement(ExportFields, {
      source,
      choice: batch(change),
      onChange: () => {},
    }),
  );
const boxes = (html: string) =>
  html.slice(html.indexOf("batchRoster")).match(/<input type="checkbox"[^>]*>/g)!;

type Batch = Extract<ExportOptions, { format: "batch" }>;
type Props = Record<string, unknown> & { children?: ReactNode };
/** Finds the elements a component returns without needing a browser. */
function find(node: ReactNode, match: (props: Props) => boolean): Props[] {
  if (Array.isArray(node)) return node.flatMap((child) => find(child, match));
  if (!isValidElement<Props>(node)) return [];
  return [
    ...(match(node.props) ? [node.props] : []),
    ...find(node.props.children, match),
  ];
}

test("the whole cast gets cue sheets unless dancers are skipped", () => {
  expect(exportOptions(source, batch())).toEqual({
    format: "batch",
    paths: true,
    indices: everyone,
  });
  expect(
    exportOptions(source, batch({ skipped: [2, 0], paths: false })),
  ).toEqual({ format: "batch", paths: false, indices: everyone.slice(1).filter((i) => i !== 2) });
  expect(exportOptions(source, batch({ skipped: everyone }))).toBeNull();
  // Skipped dancers and the dancer of another format don't affect each other.
  expect(exportOptions(source, batch({ focus: 3 }))).not.toHaveProperty("focus");
  expect(
    exportOptions(source, batch({ format: "pdf", skipped: everyone })),
  ).toEqual({ format: "pdf", layout: "overview", focus: null, paths: true });
});

test("the roster is numbered, labelled and says how many are selected", () => {
  const html = render({ skipped: [1] });
  expect(html).toMatch(/<fieldset class="batchRoster" aria-describedby="([^"]+)"><legend>Dancers<\/legend>.*id="\1" aria-live="polite"/s);
  expect(html).toContain(`${everyone.length - 1} of ${everyone.length} selected`);
  data.dancers.forEach(({ name }, i) => expect(html).toContain(`${i + 1}. ${name}</span></label>`));
  expect(boxes(html)).toHaveLength(everyone.length);
  expect(boxes(html).map((box) => box.includes("checked"))).toEqual(everyone.map((i) => i !== 1));
  expect(html).toContain('id="exportPaths"');
  expect(html).not.toMatch(/exportDancer|exportLayout/);
  expect(render({ format: "pdf" })).not.toContain("batchRoster");
});

test("dancers can be toggled, all selected and all cleared", () => {
  const changed = vi.fn();
  const roster = BatchRoster({ data, skipped: [1, 2], onChange: changed });
  const use = (match: (props: Props) => boolean, event: string, value?: unknown) =>
    (find(roster, match)[0][event] as (value: unknown) => void)(value);
  use((p) => p.id === "batchAll", "onClick");
  expect(changed).toHaveBeenLastCalledWith([]);
  use((p) => p.id === "batchNone", "onClick");
  expect(changed).toHaveBeenLastCalledWith(everyone);
  use((p) => p.value === 1, "onChange", { target: { checked: true } });
  expect(changed).toHaveBeenLastCalledWith([2]);
  use((p) => p.value === 4, "onChange", { target: { checked: false } });
  expect(changed).toHaveBeenLastCalledWith([1, 2, 4]);
  expect(batchIndices(data, [2, 1])).toEqual(everyone.filter((i) => i !== 1 && i !== 2));
});

test("status and progress describe each step", () => {
  expect(batchStatus("idle", 0)).toBe("Choose at least one dancer.");
  expect(batchStatus("idle", 1)).toContain("Ready to create 1 cue sheet.");
  expect(batchStatus("running", 8)).toBe("Creating 8 cue sheets…");
  expect(batchStatus("cancelled", 8)).toBe("Cancelled. No ZIP was created.");
  expect(batchStatus("failed", 8, 0, "No canvas.")).toBe("No ZIP was created. No canvas.");
  expect(batchStatus("done", 8, 2049)).toBe("8 cue sheets. Music is never included. · 3 KB");
  const html = renderToStaticMarkup(
    createElement(BatchProgress, { completed: 3, total: 8, onCancel: () => {} }),
  );
  expect(html).toMatch(/<progress aria-label="Cue sheets created" aria-valuetext="3 of 8" value="3" max="8"/);
  expect(html).toContain("cancelExport");
});

/** Starts a batch whose file is delivered by hand. */
async function run() {
  let deliver!: (file: File) => void, fail!: (error: Error) => void;
  mocks.create.mockReturnValueOnce(
    new Promise<File>((resolve, reject) => {
      deliver = resolve;
      fail = reject;
    }),
  );
  const finish = vi.fn(),
    progress = vi.fn(),
    options = exportOptions(source, batch())!;
  const cancel = startExport({ data, options }, 0, finish, progress);
  await vi.runAllTimersAsync();
  const passed = mocks.create.mock.lastCall![1] as Batch;
  return { deliver, fail, finish, progress, cancel, passed };
}
const zip = new File(["zip"], "cast.zip");

test("a batch reports its progress and file", async () => {
  const { deliver, finish, progress, passed } = await run();
  expect(passed).toMatchObject({ format: "batch", paths: true, indices: everyone });
  passed.onProgress!(1, 8);
  expect(progress).toHaveBeenCalledExactlyOnceWith(1, 8);
  deliver(zip);
  await vi.runAllTimersAsync();
  expect(finish).toHaveBeenCalledExactlyOnceWith({ file: zip });
});

test("nothing arrives from a cancelled batch", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  for (const end of ["deliver", "fail"] as const) {
    const job = await run();
    expect(job.passed.signal!.aborted).toBe(false);
    job.cancel();
    expect(job.passed.signal!.aborted).toBe(true);
    job.passed.onProgress!(2, 8);
    if (end === "deliver") job.deliver(zip);
    else job.fail(new DOMException("Stopped", "AbortError"));
    await vi.runAllTimersAsync();
    expect(job.progress).not.toHaveBeenCalled();
    expect(job.finish).not.toHaveBeenCalled();
  }
  expect(logged).not.toHaveBeenCalled();
});

test("a job cancelled before it starts creates nothing", async () => {
  startExport({ data, options: exportOptions(source, batch())! }, 150, vi.fn(), vi.fn())();
  await vi.runAllTimersAsync();
  expect(mocks.create).not.toHaveBeenCalled();
});

test("a failed batch gives its reason and can be run again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const first = await run();
  first.fail(Error("Could not export Mia."));
  await vi.runAllTimersAsync();
  expect(first.finish).toHaveBeenCalledExactlyOnceWith({ error: "Could not export Mia." });
  const second = await run();
  second.deliver(zip);
  await vi.runAllTimersAsync();
  expect(second.finish).toHaveBeenCalledExactlyOnceWith({ file: zip });
});
