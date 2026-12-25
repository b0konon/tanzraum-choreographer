import { expect, test } from "vitest";
import {
  identify,
  isSilentVideo,
  sniff,
  toWav,
  withType,
} from "../src/audioFile";

const bytes = (...parts: (string | number | number[])[]) =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string"
        ? [...part].map((c) => c.charCodeAt(0))
        : typeof part === "number"
          ? Array<number>(part).fill(0)
          : part,
    ),
  );
const mp3 = [0xff, 0xfb, 0x90, 0x44];

test.each([
  ["mp3", bytes(mp3)],
  ["mp3", bytes(20, mp3)],
  ["aac", bytes([0xff, 0xf1, 0x50, 0x80])],
  ["mp4", bytes([0, 0, 0, 28], "ftypM4A ")],
  ["mp4", bytes([0, 0, 0, 32], "ftypisom")],
  ["mov", bytes([0, 0, 0, 20], "ftypqt  ")],
  ["mov", bytes([0, 0, 0, 8], "wide")],
  ["wav", bytes("RIFF", 4, "WAVE")],
  ["aiff", bytes("FORM", 4, "AIFC")],
  ["flac", bytes("fLaC", 4)],
  ["ogg", bytes("OggS", 4)],
  ["webm", bytes([0x1a, 0x45, 0xdf, 0xa3], 4)],
  ["caf", bytes("caff", 4)],
  ["wma", bytes([0x30, 0x26, 0xb2, 0x75], 4)],
  [null, bytes("RIFF", 4, "AVI ")],
  [null, bytes("a shopping list")],
  [null, bytes([0xff, 0xfe], "h", 1, "i", 1)], // UTF-16 text
  [null, bytes([0xff, 0xd8, 0xff, 0xe0])], // JPEG
  [null, bytes(64)],
  [null, bytes()],
] as const)("recognizes %s by its first bytes", (kind, head) => {
  expect(sniff(head)).toBe(kind);
});

test("looks behind tags of any size, also when several follow each other", async () => {
  // Sizes keep seven bits per byte: 0x04 0x00 is 512.
  const cover = bytes("ID3", [3, 0, 0, 0, 1, 0x04, 0x00], 16384 + 512);
  const tag = bytes("ID3", [4, 0, 0, 0, 0, 0, 5], 5);
  const footer = bytes("ID3", [4, 0, 16, 0, 0, 0, 5], 15);
  expect(await identify(new Blob([cover, bytes(mp3)]))).toBe("mp3");
  expect(await identify(new Blob([tag, footer, bytes("fLaC")]))).toBe("flac");
  expect(await identify(new Blob([tag, "unusual start"]))).toBe("mp3");
  expect(await identify(new Blob([]))).toBeNull();
});

test("corrects a wrong or missing type and leaves fitting ones alone", async () => {
  const wrong = new File(["sound"], "song.mp3", { type: "audio/mpeg" });
  const typed = withType(wrong, "mp4");
  expect(typed.type).toBe("audio/mp4");
  expect(await typed.text()).toBe("sound");
  expect(wrong).toMatchObject({ name: "song.mp3", type: "audio/mpeg" });
  expect(withType(new File([], "song"), "webm").type).toBe("audio/webm");
  for (const [type, kind] of [
    ["audio/mpeg", "mp3"],
    ["audio/mp3", "mp3"],
    ["audio/x-m4a", "mp4"],
    ["video/mp4", "mp4"],
    ["video/webm;codecs=vp8", "webm"],
    ["audio/x-wav", "wav"],
    ["audio/whatever", null],
  ] as const) {
    const file = new File([], "song", { type });
    expect(withType(file, kind)).toBe(file);
  }
});

test("tells videos without sound from those with sound", async () => {
  const track = (handler: string) => bytes("hdlr", 8, handler);
  const movie = (...handlers: string[]) => {
    const body = bytes(...handlers.map((h) => [...track(h)]));
    return new Blob([
      bytes([0, 0, 0, 12], "ftypisom"),
      bytes([0, 0, 0, 1], "mdat", 7, [20], 4),
      bytes([0, 0, 0, 8 + body.length], "moov"),
      body,
    ]);
  };
  expect(await isSilentVideo(movie("vide"), "mp4")).toBe(true);
  expect(await isSilentVideo(movie("vide", "soun"), "mp4")).toBe(false);
  expect(await isSilentVideo(movie("soun"), "mov")).toBe(false);
  expect(await isSilentVideo(new Blob(["V_VP8"]), "webm")).toBe(true);
  expect(await isSilentVideo(new Blob(["V_VP8 A_OPUS"]), "webm")).toBe(false);
  // Damaged files are left for the player to judge.
  expect(await isSilentVideo(new Blob([bytes(40)]), "mp4")).toBe(false);
});

test("writes clipped, interleaved 16-bit samples", async () => {
  const channels = [
    new Float32Array([0, 1, 2]),
    new Float32Array([0.5, -1, -2]),
  ];
  const wav = toWav({
    length: 3,
    sampleRate: 44100,
    numberOfChannels: 2,
    getChannelData: (i) => channels[i],
  });
  const buffer = await wav.arrayBuffer(),
    view = new DataView(buffer);
  expect(sniff(new Uint8Array(buffer))).toBe("wav");
  expect(view.getUint32(4, true)).toBe(buffer.byteLength - 8);
  expect(view.getUint32(28, true)).toBe(176400);
  expect(view.getUint32(40, true)).toBe(12);
  expect([...new Int16Array(buffer.slice(44))]).toEqual([
    0, 16383, 32767, -32767, 32767, -32767,
  ]);
});
