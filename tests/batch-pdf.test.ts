import { routineRevision } from "../src/routineRevision";
import { unzipSync } from "fflate";
import { afterEach, expect, it, vi } from "vitest";
import { createExport } from "../src/exportFiles";
import { sample } from "../src/model";
import { rehearsalPdf } from "../src/rehearsalPdf";

vi.mock("../src/rehearsalPdf", () => ({
  rehearsalPdf: vi.fn(async (_data, { focus }) => new Blob([`PDF ${focus}`])),
}));

afterEach(() => {
  vi.resetAllMocks();
});

const batch = { format: "batch", paths: false } as const;

it("stores personal PDFs sequentially in roster order with unique safe names", async () => {
  const data = sample();
  data.title = "../Show?";
  data.dancers[1].name = data.dancers[4].name = "Zoë/星";
  const indices = [4, 1];
  const onProgress = vi.fn(() => {
    expect(rehearsalPdf).toHaveBeenCalledTimes(onProgress.mock.calls.length);
  });
  const file = await createExport(data, { ...batch, indices, onProgress });
  expect(indices).toEqual([4, 1]);
  expect(file).toBeInstanceOf(File);
  expect(file.type).toBe("application/zip");
  expect(file.name).toBe("_Show_ - personal PDFs.zip");
  expect(vi.mocked(rehearsalPdf).mock.calls).toEqual(
    [1, 4].map((focus) => [
      data,
      {
        layout: "personal",
        focus,
        paths: false,
        revision: routineRevision(data),
      },
    ]),
  );
  expect(onProgress.mock.calls).toEqual([
    [1, 2],
    [2, 2],
  ]);
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      expect(entry.compression).toBe(0);
      return true;
    },
  });
  expect(Object.keys(entries)).toEqual([
    "02 - Zoë_星 - .._Show_.pdf",
    "05 - Zoë_星 - .._Show_.pdf",
  ]);
  expect(
    Object.values(entries).map((bytes) => new TextDecoder().decode(bytes)),
  ).toEqual(["PDF 1", "PDF 4"]);
});

it.each(
  [[], [1, 1], [1, -1], [1, 8], [1, 1.5], [NaN]].map((indices) => ({
    indices,
  })),
)(
  "rejects invalid selection $indices before rendering",
  async ({ indices }) => {
    await expect(createExport(sample(), { ...batch, indices })).rejects.toThrow(
      /dancer/i,
    );
    expect(rehearsalPdf).not.toHaveBeenCalled();
  },
);

it.each([0, 1, 2])(
  "cancels after %i PDFs without returning a ZIP",
  async (count) => {
    const controller = new AbortController();
    if (!count) controller.abort();
    const result = createExport(sample(), {
      ...batch,
      indices: [4, 1],
      signal: controller.signal,
      onProgress(completed) {
        if (completed === count) controller.abort();
      },
    });
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(rehearsalPdf).toHaveBeenCalledTimes(count);
  },
);

it("identifies a failed PDF and stops before later dancers", async () => {
  const onProgress = vi.fn();
  vi.mocked(rehearsalPdf)
    .mockResolvedValueOnce(new Blob(["first"]))
    .mockRejectedValueOnce(Error("Canvas failed."));
  await expect(
    createExport(sample(), {
      ...batch,
      indices: [0, 1, 2],
      onProgress,
    }),
  ).rejects.toThrow(/02 - Leo.*Canvas failed/);
  expect(onProgress.mock.calls).toEqual([[1, 3]]);
  expect(rehearsalPdf).toHaveBeenCalledTimes(2);
});
