import { expect, test } from "vitest";
import { example } from "../src/example";
import {
  fitMarkers,
  markerDiameter,
  markerInitials,
  markerLook,
} from "../src/markerFit";
import type { Formation, Point, Routine } from "../src/model";
import { nearestDancer } from "../src/pointers";
import { setWing } from "../src/wings";

const stage = { width: 16, depth: 12, speed: 2, spacing: 0.8 };
/** A formation from places in metres. */
const form = (places: Point[]): Formation => ({
  name: "",
  note: "",
  duration: 8,
  travel: 4,
  points: places.map(([x, y]) => [(x * 100) / 16, (y * 100) / 12]),
});
// Rows of five, a metre apart and staggered.
const block: Point[] = Array.from({ length: 15 }, (_, i) => {
  const row = Math.floor(i / 5);
  return [4 + (i % 5) + (row % 2) / 2, 4 + row];
});
const crowd = () => ({ stage, forms: Array.from({ length: 4 }, () => form(block)) });
const short = block.map(() => 2.5); // Names, in em.
const editor = (width: number) => markerLook.editor(width, width * 0.75);

test("the usual distance sets one size for the whole routine", () => {
  const data = crowd();
  expect(markerDiameter(data)).toBeCloseTo(0.65);
  // Side by side there is no name in between.
  const rows = { stage, forms: [form(block.slice(0, 5))] };
  expect(markerDiameter(rows)).toBeCloseTo(0.9);
  const spread = { stage, forms: [form([[2, 2], [8, 2], [2, 9], [8, 9]])] };
  expect(markerDiameter(spread)).toBeCloseTo(4.55);
  expect(markerDiameter({ stage, forms: [form([[2, 2]])] })).toBe(Infinity);
});

test("one tight pair doesn't shrink everybody, a tight cast does", () => {
  const data = crowd();
  data.forms[1].points[0] = [
    data.forms[1].points[1][0] - 1,
    data.forms[1].points[1][1],
  ];
  expect(markerDiameter(data)).toBeCloseTo(0.65);
  // Nor in a routine that has just begun.
  const four: Point[] = [[2, 2], [2.2, 2], [6, 2], [10, 2]];
  expect(markerDiameter({ stage, forms: [form(four)] })).toBeGreaterThan(3);
  const half = { stage, forms: [form(block.map(([x, y]) => [x / 2, y / 2]))] };
  expect(markerDiameter(half)).toBeCloseTo(0.325);
});

test("dancers waiting in a wing are nobody's neighbours", () => {
  const places: Point[] = [[2, 2], [2, 2.1], [2.1, 2], [6, 2], [10, 2], [14, 2]];
  const data = { stage, forms: [form(places)] };
  setWing(data.forms[0], [1, 2], "left");
  expect(markerDiameter(data)).toBeCloseTo(3.6);
});

test("circles and names of a crowd stay clear of each other", () => {
  const data = crowd();
  for (const width of [592, 772, 870]) {
    const metre = width / 16,
      { size, crowded, fonts, cuts } = fitMarkers(data, width, editor(width), short);
    expect(crowded).toBe(true);
    expect(size).toBeCloseTo(0.65 * metre);
    // The name ends above the next row.
    expect(Math.max(...fonts!.map((n) => n ?? 14)) * 1.2 + 1).toBeLessThanOrEqual(
      metre - size + 0.01,
    );
    expect(Math.min(...fonts!.map((n) => n ?? 14))).toBeGreaterThanOrEqual(9);
    expect(cuts.flat()).toEqual([]);
  }
});

test("long names get smaller type, then an ellipsis, and only where they must", () => {
  const data = crowd(),
    widths = (em: number) => short.map((n, i) => (i === 7 ? em : n));
  const wide = fitMarkers(data, 870, editor(870), widths(5));
  expect(wide.fonts![7]!).toBeLessThan(14);
  expect(wide.cuts.flat()).toEqual([]);
  const narrow = fitMarkers(data, 592, editor(592), widths(9));
  expect(narrow.fonts![7]).toBe(9);
  for (const cut of narrow.cuts) {
    expect(cut[7]).toBeLessThan(9 * 9);
    expect(cut[7]! + 2.5 * 9).toBeLessThan(2 * 37);
  }
  // Someone who comes close once has the whole name everywhere else.
  data.forms[1].points[0][0] += 3;
  const close = fitMarkers(data, 772, editor(772), short);
  expect(close.cuts.map((cut) => cut[0] !== undefined)).toEqual([
    false,
    true,
    false,
    false,
  ]);
  expect(close.fonts![0]).toBe(fitMarkers(crowd(), 772, editor(772), short).fonts![0]);
});

test("initials get the room where names would be unreadable", () => {
  const { size, fonts } = fitMarkers(crowd(), 361, editor(361), short);
  expect(fonts).toBeNull();
  expect(size).toBeCloseTo((0.9 * 361) / 16);
  // An initial has to stay readable, whatever the distance.
  expect(fitMarkers(crowd(), 160, editor(160), short).size).toBe(18);
  const names = ["Mio", "Mats", "Zoe", " Ödön", "👩‍🚀 Ada"];
  expect(markerInitials(names, false)).toEqual(["M", "M", "Z", "Ö", "👩‍🚀"]);
  expect(markerInitials(names, true)).toEqual(["Mi", "Ma", "Z", "Ö", "👩‍🚀"]);
});

test("the example looks as usual on tablets and phones", () => {
  const data: Routine = example(),
    names = data.dancers.map(({ name }) => name.length * 0.62);
  for (const [view, width] of [
    ["editor", 604],
    ["editor", 760],
    ["editor", 358],
    ["rehearsal", 744],
    ["rehearsal", 362],
  ] as const) {
    const usual = markerLook[view](width, width * 0.7, 6);
    expect(fitMarkers(data, width, usual, names)).toEqual({
      size: usual.size,
      crowded: false,
      fonts: names.map(() => undefined),
      cuts: data.forms.map(() => []),
    });
  }
});

test("a press belongs to the dancer whose center is nearest", () => {
  const parent = { querySelectorAll: () => markers };
  const markers = [100, 130, 160].map((x, i) => ({
    dataset: { index: String(i) },
    parentElement: parent,
    getBoundingClientRect: () => ({ x: x - 12, y: 88, width: 24, height: 24 }),
  })) as unknown as HTMLElement[];
  const at = (clientX: number, i: number) =>
    nearestDancer({ clientX, clientY: 104 }, markers[i]);
  // The last one's area is on top.
  expect(at(142, 2)).toBe(1);
  expect(at(148, 2)).toBe(2);
  expect(at(80, 0)).toBe(0);
});
