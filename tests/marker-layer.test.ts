import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { MarkerLayer, markerRows, placeRow } from "../src/MarkerLayer";
import type { SongMarker } from "../src/model";
import { fitView } from "../src/timeline";

const mark = (name: string, start: number, end?: number): SongMarker => ({
  id: name,
  name,
  start,
  ...(end !== undefined && { end }),
});
const render = (markers?: SongMarker[], view = fitView(100), width = 1000) =>
  renderToStaticMarkup(
    createElement(MarkerLayer, { markers, view, width, total: 100 }),
  );
const names = (markers: SongMarker[]) =>
  markerRows(markers, 100).map(({ sections, points }) => [
    sections.map((m) => m.name),
    points.map((m) => m.name),
  ]);

test("a project without markers in reach gets no lane", () => {
  expect(render()).toBe("");
  expect(render([])).toBe("");
  // The routine became shorter than the marker's time.
  expect(render([mark("Encore", 140, 160)])).toBe("");
  // Out of view is different. The lane stays so the stage doesn't jump.
  const panned = render([mark("Intro", 0, 8)], { start: 50, span: 10 });
  expect(panned).toContain("markerLane");
  expect(panned).not.toContain("Intro");
});

test("sections are bars and bookmarks are flags", () => {
  const html = render([mark("Chorus", 20, 60), mark("Drop", 70)]);
  expect(html).toContain('class="songSection" style="left:200px;width:400px"');
  expect(html).toMatch(/class="songPoint" style="left:700px[^>]*><i[^>]*><\/i><span>Drop/);
  // A list elsewhere reads them out, and nothing here takes a pointer.
  expect(html).toContain('aria-hidden="true"');
  expect(html).not.toMatch(/<button|tabindex/);
});

test("only overlapping sections need a second row, and there is no third", () => {
  expect(names([mark("B", 10, 20), mark("A", 0, 10)])).toEqual([
    [["A", "B"], []],
  ]);
  const many = [0, 1, 2, 3].map((i) => mark("S" + i, i * 5, 50 + i));
  expect(names(many)).toEqual([
    [["S0", "S2"], []],
    [["S1", "S3"], []],
  ]);
  // A bookmark takes the row that is free at its time.
  expect(
    names([mark("A", 0, 30), mark("B", 20, 60), mark("p", 10), mark("q", 40)]),
  ).toEqual([
    [["A"], ["q"]],
    [["B"], ["p"]],
  ]);
});

test("a section cut by the view keeps its name in sight", () => {
  const [row] = markerRows([mark("Long chorus", 10, 90)], 100);
  const [bar] = placeRow(row, { start: 40, span: 20 }, 600).sections;
  expect(bar).toMatchObject({
    from: 0,
    to: 600,
    cutLeft: true,
    cutRight: true,
    name: { from: 0, to: 600 },
  });
});

test("names of a section and the bookmarks on it stay apart", () => {
  const [row] = markerRows(
    [mark("Chorus", 20, 60), mark("Chorus start", 20), mark("Lift", 40)],
    100,
  );
  const { sections, flags } = placeRow(row, fitView(100), 1000);
  expect(flags.map((f) => f.text)).toEqual(["Chorus start", "Lift"]);
  expect(sections[0].name!.from).toBe(flags[0].to);
  expect(sections[0].name!.to).toBe(flags[1].from);
});

test("crowded bookmarks share a counted flag until zooming parts them", () => {
  const markers = [mark("One", 50), mark("Two", 50.4), mark("Three", 50.8)],
    [row] = markerRows(markers, 100);
  const [flag, ...rest] = placeRow(row, fitView(100), 1000).flags;
  expect(rest).toEqual([]);
  expect(flag.text).toBe("3");
  expect(flag.poles).toEqual([500, 504, 508].map((x) => expect.closeTo(x)));
  const near = placeRow(row, { start: 49, span: 4 }, 1000).flags;
  expect(near.map((f) => f.text)).toEqual(["One", "Two", "Three"]);
  // A little closer than their names are long, no flag runs into the next.
  const tight = placeRow(row, { start: 40, span: 20 }, 1000).flags;
  expect(tight).toHaveLength(3);
  tight.slice(1).forEach((f, i) => expect(tight[i].to).toBeLessThan(f.from));
});

test("the last moment of the song hangs its flag inwards", () => {
  const [row] = markerRows([mark("Final pose", 100)], 100);
  const [flag] = placeRow(row, fitView(100), 320).flags;
  expect(flag).toMatchObject({ flipped: true, to: 320, text: "Final pose" });
  expect(flag.from).toBeGreaterThan(200);
  // The section that ends there keeps at least half of its bar.
  const [song] = markerRows(
      [mark("Bridge", 70, 85), mark("Outro", 85, 100), mark("Final pose", 100)],
      100,
    ),
    { sections, flags } = placeRow(song, fitView(100), 360);
  expect(flags[0].from).toBeGreaterThanOrEqual(306 + 27);
  expect(sections.map((s) => s.name?.to)).toEqual([
    306,
    expect.closeTo(flags[0].from),
  ]);
});

test("very short sections still show, without a name", () => {
  const [row] = markerRows([mark("Hit", 10, 10.1)], 100);
  const [bar] = placeRow(row, fitView(100), 320).sections;
  expect(bar.to - bar.from).toBeCloseTo(3);
  expect(bar.name).toBeNull();
  // Before the first measurement there is nothing to place.
  expect(placeRow(row, fitView(100), 0)).toEqual({ sections: [], flags: [] });
});
