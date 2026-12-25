import "fake-indexeddb/auto";
import { afterEach, expect, test, vi } from "vitest";
import { edit, get, historyStep, init, listProjects } from "../src/editor";
import { sample, type StageBackground } from "../src/model";
import { importBackground, loadBackground } from "../src/stageBackground";
import { library, projectFiles, validateRoutine } from "../src/storage";

const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const src = "data:image/png;base64," + png;
const background: StageBackground = { src, fit: "cover", opacity: 0.6 };
const oversized = src.slice(0, -4) + "AAAA".repeat(700000);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("background survives autosave, undo, redo, duplication and project files", async () => {
  const row = await library.create({ data: sample() });
  await init();
  edit((data) => {
    data.background = background;
  });
  historyStep();
  expect(get().data.background).toBeUndefined();
  historyStep(true);
  expect(get().data.background).toEqual(background);
  await listProjects();
  const copy = await library.duplicate(row.id);
  expect(copy.data.background).toEqual(background);
  expect((await projectFiles.open(await projectFiles.save(copy))).data).toEqual(
    copy.data,
  );
  const legacy = new Blob([JSON.stringify(sample())]);
  expect((await projectFiles.open(legacy)).data.background).toBeUndefined();
});

test("opacity endpoints and all three fit modes are valid", () => {
  for (const fit of ["contain", "cover", "fill"] as const)
    for (const opacity of [0, 1])
      validateRoutine({ ...sample(), background: { src, fit, opacity } });
});

test("rejects malformed, remote, oversized and disguised backgrounds", async () => {
  for (const change of [
    { fit: "stretch" },
    { opacity: NaN },
    { opacity: -0.01 },
    { opacity: 1.01 },
    { opacity: "1" },
    { src: null },
    { src: "https://example.org/bg.png" },
    { src: "data:image/svg+xml;base64," + png },
    {
      src:
        "data:image/png;base64," +
        btoa("<svg xmlns='http://www.w3.org/2000/svg'/>"),
    },
    { src: src.replace("png", "jpeg") },
    { src: src.slice(0, -1) },
    { src: src.slice(0, -4) + "!!!!" },
    { src: oversized },
  ]) {
    const data = { ...sample(), background: { ...background, ...change } };
    expect(() => validateRoutine(data as ReturnType<typeof sample>)).toThrow(
      /background/,
    );
  }
  const data = { ...sample(), background: null };
  await expect(
    projectFiles.open(new Blob([JSON.stringify(data)])),
  ).rejects.toThrow(/background/);
  const file = new File(["<svg/>"], "fake.png", { type: "image/png" });
  await expect(importBackground(file)).rejects.toThrow(/background/);
});

function mockImage(width: number, height: number) {
  const decode = vi.fn(async () => {});
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = width;
      naturalHeight = height;
      decode = decode;
    },
  );
  return decode;
}

test("browser rejects oversized dimensions and undecodable archive images", async () => {
  const decode = mockImage(1, 2049);
  await expect(loadBackground(background)).rejects.toThrow(/2048/);
  decode.mockRejectedValueOnce(Error("decode failed"));
  const file = await projectFiles.save({ data: { ...sample(), background } });
  await expect(projectFiles.open(file)).rejects.toThrow(/background/);
});

test("re-encodes with alpha support, scales proportionally and retries oversized payloads", async () => {
  mockImage(4096, 2048);
  const drawImage = vi.fn();
  const toDataURL = vi.fn().mockReturnValueOnce(oversized).mockReturnValue(src);
  const canvas = { getContext: () => ({ drawImage }), toDataURL };
  vi.stubGlobal("document", { createElement: () => canvas });
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  const file = new File([Buffer.from(png, "base64")], "stage.png", {
    type: "image/png",
  });
  await expect(importBackground(file)).resolves.toEqual({
    src,
    fit: "contain",
    opacity: 0.4,
  });
  expect(drawImage.mock.calls.map((args) => args.slice(3))).toEqual([
    [2048, 1024],
    [1536, 768],
  ]);
  expect(toDataURL).toHaveBeenCalledWith("image/webp", expect.any(Number));
  expect(revoke).toHaveBeenCalledOnce();
});
