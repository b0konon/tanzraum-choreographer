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
import {
  keepGaps,
  openGaps,
  outcomeNote,
  outcomes,
  toRedistribute,
  type Spacing,
} from "../src/CastSpacing";
import { planCast } from "../src/castVariation";
import type { Crews } from "../src/CrewPicker";
import { sample } from "../src/model";
import { setWing } from "../src/wings";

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
function plan(drafts: Drafts, spacing: Spacing, source = data) {
  const changes = toChanges(drafts),
    open = openGaps(source, changes),
    asked = toRedistribute(spacing, open),
    { data: variation, adjusted } = planCast(source, "Preview", changes, asked),
    results = outcomes(source, variation!, changes, asked, adjusted);
  return { changes, open, asked, variation, results };
}
const review = (drafts: Drafts, spacing = keepGaps, source = data) => {
  return renderToStaticMarkup(
    createElement(CastReview, {
      data: source,
      ...plan(drafts, spacing, source),
      spacing,
      respace: nothing,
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
  expect(html).toContain("Nobody is moved.");
  expect(html).toContain('aria-label="Lineup comparison"');
  expect(tag(html, "castTitle")).toMatch(/required.*maxLength="45"/);
});

/** Mia is absent. She waits offstage in formation 1, and only she is free in 2. */
function mixed() {
  const source = sample();
  setWing(source.forms[0], [0], "left");
  source.forms[1].locked = source.dancers.map((_, i) => i > 0);
  return source;
}
const all: Spacing = { mode: "all", chosen: [] };

test("gaps stay by default and redistribution needs a gap onstage", () => {
  const html = review({ 0: absent() });
  expect(tag(html, "castSpacing-gaps")).toContain('checked=""');
  expect(tag(html, "castSpacing-all")).not.toContain("checked");
  expect(html).toContain("Gaps stay in 6 formations.");
  expect(html).not.toContain("castPreviewNote");
  expect(html).not.toContain("movement warnings");
  expect(review({ 0: stand("Sam") })).not.toContain("castSpacing");
  // Someone who never comes onstage leaves nothing to close.
  const source = sample();
  for (const form of source.forms) setWing(form, [0], "left");
  expect(review({ 0: absent() }, all, source)).not.toContain("castSpacing");
});

test("only chosen formations with a gap are redistributed", () => {
  expect(openGaps(mixed(), [{ index: 0 }])).toEqual([1, 2, 3, 4, 5]);
  expect(openGaps(data, toChanges({ 0: stand("Sam") }))).toEqual([]);
  const open = [1, 3, 5];
  expect(toRedistribute(keepGaps, open)).toEqual([]);
  expect(toRedistribute(all, open)).toEqual(open);
  // Leaving "selected" doesn't apply it, and a formation without a gap drops out.
  expect(toRedistribute({ mode: "gaps", chosen: [3] }, open)).toEqual([]);
  expect(toRedistribute({ mode: "some", chosen: [5, 0, 1] }, open)).toEqual([1, 5]);
});

test("outcomes agree with the plan and leave the source alone", () => {
  const source = mixed(),
    before = structuredClone(source);
  const { variation, results } = plan({ 0: absent() }, all, source);
  expect(results[0].kind).toBe("noGap");
  expect(results[1]).toEqual({ kind: "skipped", why: "stuck" });
  // Formation 4 is a straight line, so closing it up moves people.
  const line = results[3];
  expect(line.kind).toBe("changed");
  const moved = variation!.dancers.flatMap(({ name }, i) =>
    String(variation!.forms[3].points[i]) === String(source.forms[3].points[i + 1])
      ? []
      : [name],
  );
  expect(line).toEqual({ kind: "changed", moved });
  expect(moved.length).toBeGreaterThan(0);
  expect(outcomeNote(line)).toContain(`moved: ${moved.join(", ")}.`);
  expect(source).toEqual(before);
  // A substitute keeps the inherited place.
  const filled = plan({ 0: absent(), 3: stand("Sam") }, all, source);
  expect(filled.results[3].kind).toBe("changed");
  expect(filled.results[3]).not.toHaveProperty("moved", expect.arrayContaining(["Sam"]));
  expect(filled.variation!.forms[3].points[2]).toEqual(source.forms[3].points[3]);
});

test("the review shows changed and skipped formations and who stays put", () => {
  const html = review({ 0: absent() }, all, mixed());
  expect(html).toMatch(/role="status">\d formations? changed, \d skipped\./);
  expect(html).toMatch(/<b>Changed:<\/b> [^<]*4\. /);
  expect(html).toMatch(/<b>Skipped, nobody onstage is free to move:<\/b> 2\. /);
  expect(html).toMatch(/<b>No gap onstage:<\/b> 1\. /);
  expect(html).toContain("Locked dancers, anyone waiting offstage and substitutes stay");
  expect(html).toContain("Check the movement warnings.");
  expect(html).not.toContain("Nobody is moved.");
  expect(html).toContain('castPreviewNote">No gap onstage here.');
});

test("formations are picked one by one and start unpicked", () => {
  const none = review({ 0: absent() }, { mode: "some", chosen: [] }, mixed());
  expect(none.match(/id="castForm\d"/g)).toHaveLength(5);
  expect(tag(none, "castForm0")).toBeUndefined();
  expect(tag(none, "castForm3")).not.toContain("checked");
  expect(none).toContain("No formation selected yet. Gaps stay in 5 formations.");
  const one = review({ 0: absent() }, { mode: "some", chosen: [3] }, mixed());
  expect(tag(one, "castForm3")).toContain('checked=""');
  expect(one).toContain("1 formation changed, 0 skipped.");
});

test("the dialog content adds no form and no accidental submit buttons", () => {
  const html =
    setup({ 0: stand("Sam") }, crews) +
    setup({ 0: stand("") }, "failed") +
    review({ 0: absent() }, { mode: "some", chosen: [3] });
  expect(html).not.toContain("<form");
  for (const button of html.match(/<button[^>]*>/g)!)
    expect(button).toContain('type="button"');
});
