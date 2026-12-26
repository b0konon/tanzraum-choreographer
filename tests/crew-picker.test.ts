import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { CrewFields, type Crews } from "../src/CrewPicker";
import { newRoutine, numberedDancers, openingPoints } from "../src/newRoutine";
import { validateRoutine, type Crew } from "../src/storage";

const crew = (id: number, name: string, names: string[]): Crew => ({
  id,
  name,
  dancers: names.map((name, i) => ({ name, color: i % 2 ? "#112233" : "#abcdef" })),
  updated: id,
});
const juniors = crew(3, "Juniors", ["Zoe", "Ava", "Mia"]);
const solo = crew(7, "Solo", ["Kai"]);
const render = (crews: Crews, chosen: Crew | null = null) =>
  renderToStaticMarkup(
    createElement(CrewFields, {
      crews,
      crew: chosen,
      choose: () => {},
      retry: () => {},
    }),
  );
const count = (html: string) => html.match(/<input[^>]*id="size"[^>]*>/)![0];
const stage = { width: 9, depth: 5, speed: 2, spacing: 0.6 };

test("numbered projects keep their dancers and opening rows", () => {
  const data = newRoutine({ title: "New", stage, dancers: numberedDancers(10) });
  expect(data.dancers.map((d) => d.name)).toEqual(
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
  );
  expect(data.dancers[8].color).toBe(data.dancers[0].color);
  expect(data.stage).toEqual(stage);
  const { points } = data.forms[0];
  expect(points.map(([, y]) => y)).toEqual([...Array(8).fill(37.5), 62.5, 62.5]);
  expect([points[0][0], points[7][0], points[8][0], points[9][0]]).toEqual([9, 91, 9, 91]);
  expect(openingPoints(1)).toEqual([[50, 50]]);
});

test("every crew size gets distinct opening positions on the floor", () => {
  for (let n = 1; n <= 60; n++) {
    const data = newRoutine({ title: "New", stage, dancers: numberedDancers(n) });
    expect(() => validateRoutine(data)).not.toThrow();
    expect(new Set(data.forms[0].points.map(String)).size).toBe(n);
  }
});

test("a project copies the crew in order and neither affects the other", () => {
  const source = structuredClone(juniors);
  const make = () => newRoutine({ title: "New", stage, dancers: source.dancers });
  const first = make(),
    second = make();
  expect(first.dancers).toEqual(juniors.dancers);
  first.dancers[0].name = "Changed";
  first.dancers.pop();
  expect(source).toEqual(juniors);
  expect(second.dancers).toEqual(juniors.dancers);
  source.dancers[1].color = "#000000";
  source.dancers.reverse();
  expect(second.dancers).toEqual(juniors.dancers);
});

test("saved crews are offered beside numbered dancers", () => {
  const html = render([juniors, solo]);
  expect(html).toContain('<option value="" selected="">Numbered dancers</option>');
  expect(html).toContain('<option value="3">Juniors · 3 dancers</option>');
  expect(html).toContain('<option value="7">Solo · 1 dancer</option>');
  expect(count(html)).not.toContain("disabled");
  expect(html).not.toContain("The project gets its own copy");
});

test("choosing a crew previews names and colors and turns the count off", () => {
  const html = render([juniors, solo], juniors);
  expect(html).toContain('<option value="3" selected="">');
  expect(html).toContain('aria-label="Juniors, 3 dancers"');
  expect(html).toContain("The project gets its own copy");
  expect(
    [...html.matchAll(/<li><i class="avatar" style="background-color:(#\w+)[^>]*>\w+<\/i><span>(\w+)/g)].map(
      ([, color, name]) => ({ name, color }),
    ),
  ).toEqual(juniors.dancers);
  // An out of range count in a hidden field would block the form unseen.
  expect(count(html)).toContain("disabled");
  expect(html).toContain('<label class="field" hidden="">');
});

test.each([
  ["loading", "Loading saved crews"],
  [[], "No saved crews yet"],
  ["failed", "Couldn&#x27;t load your saved crews"],
] as [Crews, string][])("the count works while crews are %j", (crews, text) => {
  const html = render(crews);
  expect(html).toContain(text);
  expect(html).toContain('role="status"');
  expect(html).not.toContain("<select");
  expect(count(html)).not.toContain("disabled");
  expect(html.includes('id="retryCrews"')).toBe(crews === "failed");
});
