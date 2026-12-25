import { Children, createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import { get } from "../src/editor";
import { removeDancer, sample, type Routine } from "../src/model";
import { setWing } from "../src/wings";

// Without a DOM, one state slot that outlives a render stands in for React's.
const state = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock("react", async (load) => ({
  ...(await load<typeof import("react")>()),
  useState: (initial: unknown) => [
    (state.value ??= initial),
    (value: unknown) => (state.value = value),
  ],
}));
import { CastPreview } from "../src/CastPreview";

beforeEach(() => (state.value = undefined));

/** The alternate drops Mia and sends Leo and Zoe to the wings. */
function lineups() {
  const original = sample(),
    variation = sample();
  removeDancer(variation, 0);
  setWing(variation.forms[0], [0], "left");
  setWing(variation.forms[0], [1], "right");
  return { original, variation };
}
type Props = Parameters<typeof CastPreview>[0];
const props = (part: Partial<Props> = {}): Props => ({
  ...lineups(),
  initialIndex: 0,
  ...part,
});
const render = (part?: Partial<Props>) =>
  renderToStaticMarkup(createElement(CastPreview, props(part)));
const figures = (html: string) => html.match(/<figure.*?<\/figure>/g)!;
const status = (html: string) => html.match(/role="status">(.*?)</)![1];
const attributes = (html: string, tag: string, a: string, b: string) =>
  [...html.matchAll(new RegExp(`<${tag}[^>]* ${a}="([^"]*)" ${b}="([^"]*)"`, "g"))].map(
    (m) => [m[1], m[2]],
  );
const button = (html: string, title: string) =>
  html.match(new RegExp(`<button[^>]*title="${title}"[^>]*>`))![0];
function find(node: unknown, title: string): ReactElement<any> | undefined {
  if (!isValidElement<any>(node)) return;
  if (node.props.title === title) return node;
  for (const child of Children.toArray(node.props.children)) {
    const found = find(child, title);
    if (found) return found;
  }
}
const press = (title: string, part?: Partial<Props>) =>
  find(CastPreview(props(part)), title)!.props.onClick();

test("labels both lineups with their roster, positions and wings", () => {
  const [original, alternate] = figures(render());
  expect(original).toContain("<strong>Original</strong><span>8 dancers</span>");
  expect(original).toContain("8 onstage · none in wings");
  expect(original).not.toContain("wing:");
  expect(original).toContain("Mia: 1.20 m from the left, 0.91 m from the back");
  expect(alternate).toContain("<strong>Alternate</strong><span>7 dancers</span>");
  expect(alternate).toContain("5 onstage · 2 in wings");
  expect(alternate).toContain("Left wing: Leo");
  expect(alternate).toContain("Right wing: Zoe");
  expect(alternate).not.toContain("Mia");
  expect(alternate.match(/<circle/g)).toHaveLength(5);
  expect(alternate.match(/<li>/g)).toHaveLength(5);
});

test("initials sit on Mini's markers for any stage and cast size", () => {
  for (const [width, depth] of [[12, 8], [6, 15], [10, 10]]) {
    const { original, variation } = lineups();
    original.stage = variation.stage = { width, depth, speed: 1.5, spacing: 0.6 };
    for (const figure of figures(render({ original, variation }))) {
      const boxes = [...figure.matchAll(/viewBox="([^"]*)"/g)].map((m) => m[1]);
      expect(boxes).toHaveLength(2);
      expect(boxes[0]).toBe(boxes[1]);
      const [, , w, h] = boxes[0].split(" ").map(Number);
      expect((w - 10) / (h - 10)).toBeCloseTo(width / depth);
      const markers = attributes(figure, "circle", "cx", "cy");
      expect(markers.length).toBeGreaterThan(0);
      expect(attributes(figure, "text", "x", "y")).toEqual(markers);
    }
  }
  const big = sample();
  big.dancers = Array.from({ length: 50 }, () => big.dancers[0]);
  big.forms[0].points = big.dancers.map((_, i) => [i * 2, 50]);
  const [figure] = figures(render({ original: big }));
  const radius = Number(figure.match(/ r="([^"]*)"/)![1]);
  expect(Number(figure.match(/font-size="([^"]*)"/)![1]) / radius).toBeCloseTo(1.35);
});

test("steps through both lineups together without touching anything else", () => {
  const part = lineups(),
    before = structuredClone(part),
    editor = get();
  press("Next formation", part);
  const html = render(part);
  expect(status(html)).toBe("Formation 2 of 6");
  for (const figure of figures(html)) expect(figure).toContain("<b>Two Rows</b>");
  press("Previous formation", part);
  press("Previous formation", part);
  expect(status(render(part))).toBe("Formation 1 of 6");
  expect(part).toEqual(before);
  expect(get()).toBe(editor);
});

test("buttons never submit the dialog and stay focusable at either end", () => {
  const first = render();
  expect(first.match(/<button/g)).toHaveLength(2);
  expect(first.match(/<button type="button"/g)).toHaveLength(2);
  expect(button(first, "Previous formation")).toContain('aria-disabled="true"');
  expect(button(first, "Next formation")).toContain('aria-disabled="false"');
  state.value = undefined;
  const last = render({ initialIndex: 5 });
  expect(button(last, "Next formation")).toContain('aria-disabled="true"');
  expect(last).not.toContain(" disabled");
  press("Next formation");
  expect(status(render())).toBe("Formation 6 of 6");
});

test("handles lineups of different lengths and an index out of range", () => {
  const variation: Routine = lineups().variation;
  variation.forms.length = 4;
  const [original, alternate] = figures(render({ variation, initialIndex: 99 }));
  expect(original).toContain("<b>Final Pose</b>");
  expect(alternate).toContain("No formation 6 in this lineup.");
  expect(alternate).toContain("7 dancers");
  expect(alternate).not.toContain("<svg");
  state.value = undefined;
  expect(status(render({ initialIndex: -1 }))).toBe("Formation 1 of 6");
});

test("a note follows its formation", () => {
  expect(render()).not.toContain("castPreviewNote");
  const notes = ["Gap closed.", "Gap stays."];
  expect(render({ notes })).toContain('castPreviewNote">Gap closed.<');
  press("Next formation");
  expect(render({ notes })).toContain('castPreviewNote">Gap stays.<');
});
