import { expect, test } from "vitest";
import { withWebmDuration } from "../src/webmDuration";

function stream(info: number[]) {
  return new Blob(
    [
      new Uint8Array([
        0x18,
        0x53,
        0x80,
        0x67,
        0xff,
        0x15,
        0x49,
        0xa9,
        0x66,
        0x80 + info.length,
        ...info,
        0x1f,
        0x43,
        0xb6,
        0x75,
        0xff,
      ]),
    ],
    { type: "video/webm" },
  );
}

test("writes duration in the recorder's ticks and preserves cluster bytes", async () => {
  const blob = stream([0x2a, 0xd7, 0xb1, 0x83, 0x1e, 0x84, 0x80]);
  const result = await withWebmDuration(blob, 3.5);
  const view = new DataView(await result.arrayBuffer());
  expect(view.getUint8(9)).toBe(0x80 + 18);
  expect(view.getFloat64(20)).toBe(1750);
  expect(await result.slice(-5).arrayBuffer()).toEqual(
    await blob.slice(-5).arrayBuffer(),
  );
  expect(await withWebmDuration(result, 10)).toBe(result);
});

test("fills a zero duration in place and leaves protected or incomplete headers alone", async () => {
  const blob = stream([0x44, 0x89, 0x84, 0, 0, 0, 0]);
  const result = await withWebmDuration(blob, 2);
  expect(result.size).toBe(blob.size);
  expect(new DataView(await result.arrayBuffer()).getFloat32(13)).toBe(2000);
  for (const input of [stream([0xbf, 0x84, 0, 0, 0, 0]), blob.slice(0, 11)]) {
    expect(await withWebmDuration(input, 2)).toBe(input);
  }
});
