import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { CountLayer, spread } from "../src/CountLayer";
import type { CountMarker } from "../src/model";
import { fitView } from "../src/timeline";

/** Every `gap` seconds from the start, counting 1 to 8. */
const beat = (n: number, gap: number): CountMarker[] =>
  Array.from({ length: n }, (_, i) => ({
    id: "c" + i,
    time: i * gap,
    count: (i % 8) + 1,
  }));
const render = (counts?: CountMarker[], view = fitView(100), width = 1000) =>
  renderToStaticMarkup(
    createElement(CountLayer, { counts, view, width, total: 100 }),
  );
const numbers = (html: string) =>
  [...html.matchAll(/<text x="([-\d.]+)"[^>]*>(\d)/g)].map((m) => [
    Number(m[1]),
    Number(m[2]),
  ]);
const ticks = (html: string) => html.match(/M[-\d.]+ 16v-4/g)?.length ?? 0;

test("a project without counts in reach gets no lane", () => {
  expect(render()).toBe("");
  expect(render([])).toBe("");
  // The routine became shorter than the count's time.
  expect(render([{ id: "late", time: 140, count: 1 }])).toBe("");
  // Out of view is different. The lane stays so the stage doesn't jump.
  const panned = render(beat(4, 1), { start: 50, span: 10 });
  expect(panned).toContain("countLane");
  expect(numbers(panned)).toEqual([]);
});

test("numbers sit at their exact times and take no pointers", () => {
  const html = render(beat(3, 5));
  expect(numbers(html)).toEqual([
    [0, 1],
    [50, 2],
    [100, 3],
  ]);
  expect(html).toContain('aria-hidden="true"');
  expect(html).not.toMatch(/<button|tabindex/);
  expect(numbers(render(beat(3, 5), { start: 4, span: 2 }))).toEqual([
    [500, 2],
  ]);
});

test("only the 1 stands out", () => {
  const html = render(beat(9, 5));
  expect(html.match(/<rect/g)).toHaveLength(2);
  expect(html.match(/<g class="one"/g)).toHaveLength(2);
});

test("without room, the ones stay longest and nothing collides", () => {
  // Ends on a 1, since any last count would fit there.
  const counts = beat(65, 1),
    kept = (scale: number) => [
      ...new Set(spread(counts, scale, 13).map(({ count }) => count)),
    ];
  expect(kept(13)).toHaveLength(8);
  expect(kept(7)).toEqual([1, 3, 5, 7]);
  expect(kept(4)).toEqual([1, 5]);
  expect(kept(2)).toEqual([1]);
  for (const scale of [0.3, 1, 3.3, 5, 9]) {
    const xs = spread(counts, scale, 13).map(({ time }) => time * scale);
    for (let i = 1; i < xs.length; i++)
      expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(13 - 1e-6);
  }
});

test("a crowded view keeps more ticks than numbers", () => {
  const html = render(beat(96, 1), fitView(100), 330);
  expect(ticks(html)).toBeGreaterThan(numbers(html).length);
  expect(new Set(numbers(html).map(([, count]) => count))).toEqual(
    new Set([1, 5]),
  );
});

test("panning never changes which numbers show", () => {
  const counts = beat(100, 1),
    shown = (start: number) =>
      numbers(render(counts, { start, span: 50 }, 330)).map(([x, count]) => [
        Math.round((x / 330) * 50 + start),
        count,
      ]);
  const early = shown(10).filter(([time]) => time >= 20),
    late = shown(20).filter(([time]) => time <= 60);
  expect(early.length).toBeGreaterThan(5);
  expect(late).toEqual(early);
});
