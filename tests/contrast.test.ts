import { expect, test } from "vitest";
import { inkOn, luminance } from "../src/contrast";
import { sample } from "../src/model";

const ratio = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

test("luminance follows WCAG", () => {
  expect(luminance("#000000")).toBe(0);
  expect(luminance("#ffffff")).toBeCloseTo(1);
  expect(ratio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
});

test("initials are readable on any dancer color", () => {
  const levels = ["00", "33", "66", "99", "cc", "ff"];
  const colors = levels.flatMap((r) =>
    levels.flatMap((g) => levels.map((b) => "#" + r + g + b)),
  );
  colors.push(...sample().dancers.map((dancer) => dancer.color));
  for (const color of colors) {
    const ink = inkOn(color) === "white" ? "#ffffff" : "#000000";
    expect(ratio(color, ink), color).toBeGreaterThanOrEqual(4.5);
  }
});

test("white ink is preferred where it can be read", () => {
  expect(inkOn("#0b7a70")).toBe("white");
  expect(inkOn("#f5d90a")).toBe("black");
});
