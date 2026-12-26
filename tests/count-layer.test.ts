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
  [...html.matchAll(/<text(?: class="one")? x="([-\d.]+)"[^>]*>(\d)/g)].map(
    (m) => [Number(m[1]), Number(m[2])],
  );
const dots = (html: string) =>
  [...html.matchAll(/<circle cx="([-\d.]+)"/g)].map((m) => Number(m[1]));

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
  expect(html.match(/<text class="one"/g)).toHaveLength(2);
});

test("close up every count has its number, otherwise the 1 and the 5", () => {
  const close = render(beat(16, 1), { start: 0, span: 16 }, 16 * 20);
  expect(numbers(close)).toHaveLength(16);
  expect(dots(close)).toEqual([]);
  const usual = render(beat(16, 1), { start: 0, span: 16 }, 16 * 14);
  expect(numbers(usual).map(([, count]) => count)).toEqual([1, 5, 1, 5]);
  // Dots stand for all the others.
  expect(dots(usual)).toHaveLength(12);
  // A count that is missing or late changes nothing for the rest.
  const uneven = beat(16, 1).filter((_, i) => i !== 6);
  expect(
    numbers(render(uneven, { start: 0, span: 16 }, 16 * 20)),
  ).toHaveLength(15);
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

test("nothing collides at any zoom", () => {
  for (const width of [90, 200, 330, 500, 800, 1500, 2100, 3000]) {
    const html = render(beat(96, 1), fitView(100), width),
      text = numbers(html).map(([x]) => x),
      all = [
        ...text.map((x) => ({ x, half: 6 })),
        ...dots(html).map((x) => ({ x, half: 1.3 })),
      ].sort((a, b) => a.x - b.x);
    expect(text.length).toBeGreaterThan(0);
    for (let i = 1; i < all.length; i++) {
      const { x, half } = all[i - 1];
      expect(all[i].x - x).toBeGreaterThan(Math.max(half, all[i].half));
    }
  }
});

test("panning never changes which numbers show", () => {
  const counts = beat(100, 1),
    shown = (start: number) =>
      numbers(render(counts, { start, span: 50 }, 330)).map(([x, count]) => [
        Math.round((x / 330) * 50 + start),
        count,
      ]);
  const early = shown(10).filter(([time]) => time >= 20),
    // The very end of a view has no room for a number.
    late = shown(20).filter(([time]) => time < 60);
  expect(early.length).toBeGreaterThan(4);
  expect(late).toEqual(early);
});
