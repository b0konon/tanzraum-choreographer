import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import {
  CastChanges,
  CastReview,
  nameProblem,
  newDraft,
  suggestTitle,
  toChanges,
  type Draft,
  type Drafts,
} from "../src/CastDialog";
import { planCast } from "../src/castVariation";
import type { Crews } from "../src/CrewPicker";
import { sample } from "../src/model";

const data = sample(); // Mia, Leo, Zoe, Finn, Ava, Noah, Ella, Kai
const cast = data.dancers;
const nothing = () => {};
const absent = (part: Partial<Draft> = {}): Draft => ({
  ...newDraft("#123456"),
  absent: true,
  ...part,
});
const stand = (name: string) => absent({ substitute: true, name });
const crews: Crews = [
  {
    id: 4,
    name: "Understudies",
    dancers: [
      { name: "Sam", color: "#abcdef" },
      { name: "Leo", color: "#fedcba" },
    ],
    updated: 1,
  },
];
const setup = (drafts: Drafts, saved: Crews = []) =>
  renderToStaticMarkup(
    createElement(CastChanges, {
      data,
      drafts,
      crews: saved,
      change: nothing,
      retry: nothing,
    }),
  );
const review = (drafts: Drafts) => {
  const changes = toChanges(drafts);
  return renderToStaticMarkup(
    createElement(CastReview, {
      data,
      variation: planCast(data, "Preview", changes).data,
      changes,
      index: 0,
      title: "Friday cast",
      rename: nothing,
      back: nothing,
    }),
  );
};
const tag = (html: string, id: string) =>
  html.match(new RegExp(`<[a-z]+[^>]*id="${id}"[^>]*>`))?.[0];

test("only absent dancers become changes, with trimmed substitutes", () => {
  expect(
    toChanges({
      0: absent(),
      2: stand(" Sam "),
      3: { ...stand("Kept for later"), absent: false },
      // A name typed before switching back to a gap doesn't count.
      5: absent({ name: "Ignored" }),
    }),
  ).toEqual([
    { index: 0 },
    { index: 2, substitute: { name: "Sam", color: "#123456" } },
    { index: 5 },
  ]);
});

test("suggested titles always fit", () => {
  expect(suggestTitle("Midnight Motion")).toBe("Midnight Motion · alt cast");
  for (const title of ["x", "x".repeat(45), "long ".repeat(30)]) {
    const suggested = suggestTitle(title);
    expect(suggested.length).toBeLessThanOrEqual(45);
    expect(planCast(data, suggested, [{ index: 0 }]).error).toBeNull();
  }
});

test("name problems agree with the planner and name the dancer", () => {
  const check = (drafts: Drafts, i: number) =>
    nameProblem(cast, drafts, i, drafts[i].name);
  const cases: [Drafts, number, string | null][] = [
    [{ 0: stand("Sam") }, 0, null],
    [{ 0: stand(" mia ") }, 0, "Mia is the absent dancer"],
    [{ 0: stand("leo") }, 0, "leo is already in this cast"],
    // Leo is free to stand in once absent too.
    [{ 0: stand("Leo"), 1: absent() }, 0, null],
    [{ 0: stand("Sam"), 1: stand("SAM") }, 1, "already stands in for Mia"],
    // An unchecked draft doesn't hold on to its substitute.
    [{ 0: { ...stand("Sam"), absent: false }, 1: stand("Sam") }, 1, null],
  ];
  for (const [drafts, i, expected] of cases) {
    const problem = check(drafts, i);
    if (expected) expect(problem).toContain(expected);
    else expect(problem).toBeNull();
    expect(planCast(data, "New", toChanges(drafts)).error === null).toBe(!expected);
  }
  expect(nameProblem(cast, {}, 0, "  ")).toBeNull();
});

test("everyone starts present and choices appear for absent dancers", () => {
  const none = setup({});
  expect(none.match(/type="checkbox"/g)).toHaveLength(8);
  expect(none).not.toContain('type="radio"');
  expect(none).toContain("Nobody is marked absent yet.");
  expect(none).toContain("Who is absent for the whole routine?");
  const html = setup({ 0: absent(), 2: stand("Sam") });
  expect(html.match(/type="radio"/g)).toHaveLength(4);
  expect(tag(html, "castSubstitute0")).toBeUndefined();
  expect(tag(html, "castSubstitute2")).toMatch(/required.*value="Sam"/);
  expect(html).toContain("2 absent · 1 gap · 1 substitute. The new project has 7 dancers.");
});

test("a substitute can come from a crew unless they already dance", () => {
  const html = setup({ 0: stand("") }, crews);
  expect(html).toContain('<optgroup label="Understudies">');
  expect(html).toContain('<option value="4:0">Sam</option>');
  expect(html).toContain('<option value="4:1" disabled="">Leo (unavailable)</option>');
  // Typing works without any crews.
  for (const saved of [[], "loading", "failed"] as Crews[]) {
    const plain = setup({ 0: stand("") }, saved);
    expect(plain).not.toContain("<select");
    expect(tag(plain, "castSubstitute0")).toBeDefined();
    expect(plain.includes("Try again")).toBe(saved === "failed");
  }
});

test("a name problem is tied to its field", () => {
  const html = setup({ 0: stand("Leo") });
  expect(tag(html, "castSubstitute0")).toMatch(/aria-invalid="true".*castSubstitute0Problem/);
  expect(html).toMatch(/id="castSubstitute0Problem">Leo is already in this cast/);
});

test("the review lists changes and explains the copy", () => {
  const html = review({ 0: absent(), 2: stand("Sam") });
  expect(html).toMatch(/8 → .*7 dancers/);
  expect(html).toContain("<b>Mia</b> is absent");
  expect(html).toContain("Leaves a gap");
  expect(html).toContain("<b>Sam</b> stands in");
  expect(html).toContain("one-time copy");
  expect(html).toContain("Nobody is moved automatically.");
  expect(html).toContain('aria-label="Lineup comparison"');
  expect(tag(html, "castTitle")).toMatch(/required.*maxLength="45"/);
});

test("the dialog content adds no form and no accidental submit buttons", () => {
  const html =
    setup({ 0: stand("Sam") }, crews) +
    setup({ 0: stand("") }, "failed") +
    review({ 0: absent() });
  expect(html).not.toContain("<form");
  for (const button of html.match(/<button[^>]*>/g)!)
    expect(button).toContain('type="button"');
});
