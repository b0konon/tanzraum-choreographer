import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { GhostControl, GhostLayer, GhostLegend } from "../src/GhostPositions";
import { ghostFrames, type GhostMode } from "../src/ghosts";
import { sample } from "../src/model";

const { forms, dancers } = sample();
const names = (index: number, mode: GhostMode) =>
  ghostFrames(forms, index, mode).map(({ side, form }) => [side, form?.name]);
const layer = (index: number, mode: GhostMode) =>
  renderToStaticMarkup(
    createElement(GhostLayer, {
      frames: ghostFrames(forms, index, mode),
      dancers,
    }),
  );
const legend = (index: number, mode: GhostMode) =>
  renderToStaticMarkup(
    createElement(GhostLegend, { frames: ghostFrames(forms, index, mode) }),
  );

test("each mode picks its neighboring formations", () => {
  expect(names(2, "off")).toEqual([]);
  expect(names(2, "previous")).toEqual([["previous", "Two Rows"]]);
  expect(names(2, "next")).toEqual([["next", "Straight Line"]]);
  expect(names(2, "both")).toEqual([
    ["previous", "Two Rows"],
    ["next", "Straight Line"],
  ]);
});
test("the ends of the routine draw no ghosts and say why", () => {
  const last = forms.length - 1;
  expect(layer(0, "previous")).not.toContain('class="ghost ');
  expect(layer(last, "next")).not.toContain('class="ghost ');
  expect(legend(0, "previous")).toContain("None (start)");
  expect(legend(last, "next")).toContain("None (end)");
  expect(layer(0, "both").match(/class="ghost next"/g)).toHaveLength(
    dancers.length,
  );
  expect(ghostFrames(forms.slice(0, 1), 0, "both")).toEqual([
    { side: "previous", form: undefined },
    { side: "next", form: undefined },
  ]);
});
test("ghosts use neighboring positions and cannot take focus", () => {
  const html = layer(1, "both");
  expect(html).toMatch(/^<div class="ghostLayer" aria-hidden="true">/);
  expect(html).not.toMatch(/<button|tabindex|data-index|class="person/);
  const [x, y] = forms[0].points[0];
  expect(html).toContain(`left:${x}%;top:${y}%">${dancers[0].name[0]}`);
});
test("the control offers every mode and marks the chosen one", () => {
  const html = renderToStaticMarkup(
    createElement(GhostControl, { mode: "both", onChange: () => {} }),
  );
  expect(html.match(/<option/g)).toHaveLength(4);
  expect(html).toContain('value="both" selected=""');
});
