import { expect, test } from "vitest";
import { covered } from "../src/visibleArea";

const area = (height: number, offsetTop = 0, scale = 1) => ({
  height,
  offsetTop,
  scale,
});

test("a keyboard takes its height from the bottom", () => {
  expect(covered(820, area(420))).toEqual({ top: 0, bottom: 400 });
});

test("a page moved up behind the keyboard keeps the dialog in the visible part", () => {
  expect(covered(820, area(420, 150))).toEqual({ top: 150, bottom: 250 });
  // The page can end up moved further than the keyboard is high.
  expect(covered(820, area(420, 460)).bottom).toBe(0);
});

test("browser bars and zooming in are not a keyboard", () => {
  const none = { top: 0, bottom: 0 };
  expect(covered(820, area(820))).toEqual(none);
  expect(covered(820, area(760))).toEqual(none);
  expect(covered(820, area(410, 200, 2))).toEqual(none);
});
