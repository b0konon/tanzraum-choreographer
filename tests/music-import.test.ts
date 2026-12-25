import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { edit, get, set } from "../src/editor";
import { setLanguage } from "../src/i18n";
import { cancelImport, importMusic, useMusicImport } from "../src/musicImport";

let answer: "loadedmetadata" | "error" | null;
const decodeAudioData = vi.fn(),
  notify = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  answer = "loadedmetadata";
  decodeAudioData.mockReset().mockResolvedValue({});
  notify.mockReset();
  vi.stubGlobal("alert", notify);
  vi.stubGlobal(
    "Audio",
    class {
      onloadedmetadata?: () => void;
      onerror?: () => void;
      src = "";
      removeAttribute() {
        this.src = "";
      }
      load() {
        if (!this.src) return;
        if (answer === "loadedmetadata")
          queueMicrotask(() => this.onloadedmetadata?.());
        if (answer === "error") queueMicrotask(() => this.onerror?.());
      }
    },
  );
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      decodeAudioData = decodeAudioData;
    },
  );
  set({ track: null, busy: false, panel: null });
});
afterEach(() => {
  cancelImport();
  setLanguage("en");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const song = (content: BlobPart = new Uint8Array([0xff, 0xfb, 0x90, 0x44])) =>
  new File([content], "song.mp3", { type: "audio/mpeg" });
async function run(file: File, wait = 20_000) {
  const done = importMusic(file);
  await vi.advanceTimersByTimeAsync(wait);
  return done;
}

test("an edit during the import doesn't drop the track", async () => {
  const file = song(),
    done = importMusic(file);
  edit((data) => (data.title = "Edited meanwhile"));
  await vi.advanceTimersByTimeAsync(1000);
  await done;
  expect(get().track).toBe(file);
  expect(get().data.title).toBe("Edited meanwhile");
  expect(notify).not.toHaveBeenCalled();
});

test("a silent media element falls back to decoding", async () => {
  answer = null;
  const file = song();
  await run(file);
  expect(decodeAudioData).toHaveBeenCalledOnce();
  expect(get().track).toBe(file);
  expect(notify).not.toHaveBeenCalled();
});

test("a track that only decodes is imported with an explanation", async () => {
  answer = "error";
  const file = song();
  await run(file);
  expect(get().track).toBe(file);
  expect(notify.mock.lastCall![0]).toContain("converted copy");
});

test.each([
  ["", "is empty"],
  ["a shopping list", "isn’t a music file"],
  [new Uint8Array([0xff, 0xfb, 0x90, 0x44]), "(MP3). It may be damaged"],
])("says why a file can't be used", async (content, reason) => {
  answer = "error";
  decodeAudioData.mockRejectedValue(new DOMException("no", "EncodingError"));
  await run(song(content));
  expect(get().track).toBeNull();
  expect(notify).toHaveBeenCalledOnce();
  expect(notify.mock.lastCall![0]).toContain(reason);
  expect(useMusicImport.getState().name).toBeNull();
});

test("failed reads point to the cloud in both languages", async () => {
  const file = song();
  file.slice = () => {
    throw new DOMException("gone", "NotReadableError");
  };
  await run(file);
  expect(notify.mock.lastCall![0]).toContain("iCloud");
  setLanguage("de");
  await run(file);
  expect(notify.mock.lastCall![0]).toContain("kann nicht gelesen werden");
  expect(get().track).toBeNull();
});

test("a slow read shows progress and can be cancelled", async () => {
  const file = song();
  file.slice = () =>
    ({ arrayBuffer: () => new Promise(() => {}) }) as unknown as Blob;
  void importMusic(file);
  await vi.advanceTimersByTimeAsync(300);
  expect(useMusicImport.getState().name).toBeNull();
  await vi.advanceTimersByTimeAsync(200);
  expect(useMusicImport.getState()).toEqual({ name: "song.mp3", slow: false });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(useMusicImport.getState().slow).toBe(true);
  cancelImport();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(useMusicImport.getState()).toEqual({ name: null, slow: false });
  expect(get().track).toBeNull();
});

test("waits for an open dialog and lets a later import win", async () => {
  set({ panel: "rename" });
  const first = song(),
    second = song();
  const done = [importMusic(first), importMusic(second)];
  await vi.advanceTimersByTimeAsync(1000);
  expect(get()).toMatchObject({ track: null, panel: "rename" });
  set({ panel: null });
  await vi.advanceTimersByTimeAsync(200);
  await Promise.all(done);
  expect(get().track).toBe(second);
});
