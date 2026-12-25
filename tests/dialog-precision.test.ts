import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Dialogs, nudge } from "../src/Dialogs";
import { useEditor, type Panel } from "../src/editor";
import { sample } from "../src/model";

// Static rendering reads the store's initial state.
function field(panel: Panel, id: string, duration: number, travel: number) {
  const data = sample();
  Object.assign(data.forms[0], { duration, travel });
  Object.assign(useEditor.getInitialState(), { data, panel });
  const html = renderToStaticMarkup(createElement(Dialogs, { findings: [] }));
  const input = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))![0];
  const read = (name: string) =>
    input.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
  return {
    step: read("step"),
    value: Number(read("value")),
    min: Number(read("min")),
    max: Number(read("max")),
  };
}

const times = [
  [8.125, 3.125],
  [8 + (9.3 - 6.2), 9.3 - 6.2],
  [25 / 3, 10 / 3],
  [3600, 3600],
];

test.each(["edit", "add"] as const)("%s keeps exact saved times", (panel) => {
  for (const [duration, travel] of times) {
    expect(field(panel, "duration", duration, travel)).toEqual({
      step: "any",
      value: duration,
      min: 0.1,
      max: 3600,
    });
    expect(field(panel, "travel", duration, travel)).toMatchObject({
      step: "any",
      value: travel,
      min: 0,
    });
  }
});

test("suggestions keep exact travel within the formation", () => {
  for (const [duration, travel] of times)
    expect(field("suggest", "moveTime", duration, travel)).toEqual({
      step: "any",
      value: travel,
      min: 0.1,
      max: duration,
    });
});

test("suggestions accept a saved travel below a tenth but never zero", () => {
  expect(field("suggest", "moveTime", 2, 0.05)).toMatchObject({
    value: 0.05,
    min: 0.05,
  });
  expect(field("suggest", "moveTime", 2, 0)).toMatchObject({
    value: 2,
    min: 0.1,
  });
});

test.each([
  ["edit", "duration"],
  ["add", "travel"],
  ["suggest", "moveTime"],
] as const)("%s labels the %s field and both step buttons", (panel, id) => {
  Object.assign(useEditor.getInitialState(), { data: sample(), panel });
  const html = renderToStaticMarkup(createElement(Dialogs, { findings: [] }));
  const [, label, group] = html.match(
    new RegExp(`<label for="${id}">([^<]*)</label><div class="stepper">(.*?)</div>`),
  )!;
  expect(group).toContain(`id="${id}"`);
  const buttons = group.match(/<button[^>]*>/g)!;
  expect(buttons).toHaveLength(2);
  for (const [i, verb] of ["Decrease", "Increase"].entries()) {
    expect(buttons[i]).toContain('type="button"');
    expect(buttons[i]).toContain(`aria-label="${verb} ${label} by 0.1"`);
  }
});

test("nudges move a tenth and keep the fractional offset", () => {
  const up = (value: string) => nudge(value, 0.1, "0", "");
  const down = (value: string) => nudge(value, -0.1, "0", "");
  expect(up("3.125")).toBe("3.225");
  expect(down("3.125")).toBe("3.025");
  expect(up("3")).toBe("3.1");
  expect(up("3.2")).toBe("3.3");
  expect(down("0.3")).toBe("0.2");
  expect(Number(up(String(10 / 3)))).toBeCloseTo(10 / 3 + 0.1, 14);
  let value = "3.125";
  for (let i = 0; i < 25; i++) value = up(value);
  expect(value).toBe("5.625");
  for (let i = 0; i < 25; i++) value = down(value);
  expect(value).toBe("3.125");
});

test("nudges stop at the field limits", () => {
  expect(nudge("3599.95", 0.1, ".1", "3600")).toBe("3600");
  expect(nudge("3600", 0.1, ".1", "3600")).toBe("3600");
  expect(nudge("0.125", -0.1, ".1", "3600")).toBe("0.1");
  expect(nudge("0.025", -0.1, "0", "")).toBe("0");
  expect(nudge("", 0.1, "0", "")).toBe("0.1");
  expect(nudge("", -0.1, ".1", "3600")).toBe("0.1");
});
