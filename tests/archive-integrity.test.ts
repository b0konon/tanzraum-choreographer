import { strToU8, zipSync } from "fflate";
import { expect, test } from "vitest";
import { crc32, DamagedArchiveError, unzipVerified } from "../src/archiveIntegrity";
import type { Routine } from "../src/model";
import { projectFiles } from "../src/storage";

const data: Routine = {
  title: "Test",
  stage: { width: 12.5, depth: 5, speed: 2, spacing: 0.8 },
  dancers: [{ name: "Zoë", color: "#123456" }],
  forms: [
    {
      name: "Intro",
      points: [[5, 6]],
      note: "Stand left",
      duration: 4,
      travel: 1,
    },
  ],
};
const audio = Uint8Array.from({ length: 5000 }, (_, i) => (i * 31) & 255);
const track = new File([audio], "song.mp3", { type: "audio/mpeg" });

async function exported(media: File | null = track) {
  const file = await projectFiles.save({ data, track: media });
  return new Uint8Array(await file.arrayBuffer());
}
const open = (bytes: Uint8Array) =>
  projectFiles.open(new Blob([new Uint8Array(bytes)]));

function find(bytes: Uint8Array, text: string, last = false) {
  const buffer = Buffer.from(bytes);
  const index = last ? buffer.lastIndexOf(text) : buffer.indexOf(text);
  expect(index).toBeGreaterThanOrEqual(0);
  return index;
}

test("crc32 matches the published check value", () => {
  expect(crc32(strToU8("123456789"))).toBe(0xcbf43926);
  expect(crc32(new Uint8Array())).toBe(0);
});

test.each([track, null])("intact exports round trip (%#)", async (media) => {
  const project = await open(await exported(media));
  expect(project.data).toEqual(data);
  if (!media) return expect(project.track).toBeNull();
  expect(project.track).toMatchObject({ name: "song.mp3", type: "audio/mpeg" });
  expect(new Uint8Array(await project.track!.arrayBuffer())).toEqual(audio);
});

test("a single flipped bit in the choreography is rejected", async () => {
  const bytes = await exported();
  bytes[find(bytes, "Stand left") + "Stand ".length] ^= 1;
  find(bytes, "Stand meft");
  const error = await open(bytes).catch((error) => error);
  expect(error).toBeInstanceOf(DamagedArchiveError);
  expect(error.message).toMatch(/damaged: choreography\.json/);
});

test("damaged manifest and audio are rejected", async () => {
  const manifest = await exported();
  manifest[find(manifest, "song.mp3")] ^= 1;
  await expect(open(manifest)).rejects.toThrow(/damaged: manifest\.json/);

  const music = await exported();
  music[find(music, "audio/original") + "audio/original".length + 2500] ^= 1;
  await expect(open(music)).rejects.toThrow(/damaged: audio\/original/);
});

test("a damaged recorded checksum is rejected", async () => {
  const bytes = await exported();
  // The last occurrence of the name follows the 46-byte central header.
  bytes[find(bytes, "choreography.json", true) - 46 + 16] ^= 1;
  await expect(open(bytes)).rejects.toThrow(/damaged: choreography\.json/);
});

test("truncated and incomplete archives have clear errors", async () => {
  const bytes = await exported();
  await expect(open(bytes.slice(0, -40))).rejects.toThrow(
    /damaged or incomplete/,
  );
  const renamed = await exported();
  renamed[find(renamed, "choreography.json", true)] ^= 1;
  await expect(open(renamed)).rejects.toThrow(/choreography\.json is missing/);
});

test("skipped entries, extra fields and comments keep checksums aligned", async () => {
  const bytes = zipSync(
    {
      "notes.txt": [strToU8("ignored"), { comment: "note" }],
      "choreography.json": [
        strToU8(JSON.stringify(data)),
        { extra: { 0x9999: new Uint8Array(7) }, comment: "Zoë" },
      ],
      "manifest.json": strToU8(
        JSON.stringify({ format: "tanzraum", version: 1, music: null }),
      ),
    },
    { level: 0 },
  );
  expect((await open(bytes)).data).toEqual(data);
  // Damage outside the project's own entries does not block an import.
  bytes[find(bytes, "ignored")] ^= 1;
  expect((await open(bytes)).data).toEqual(data);
});

test("reads views into a larger buffer", async () => {
  const bytes = await exported();
  const padded = new Uint8Array(bytes.length + 20);
  padded.set(bytes, 10);
  const view = padded.subarray(10, 10 + bytes.length);
  expect(unzipVerified(view, () => true)["audio/original"]).toEqual(audio);
});
