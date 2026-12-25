import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const read = (name: string) => readFileSync("src/" + name, "utf8");
const css = read("style.css");

function tokens(selector: string) {
  const start = css.indexOf(selector + " {"),
    body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]),
  );
}
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

test.each([":root", '[data-theme="dark"]'])(
  "text in fields is readable with %s",
  (theme) => {
    const color = tokens(theme);
    for (const [ink, field] of [
      ["field-ink", "field"],
      ["field-hint", "field"],
      ["danger", "field"],
      ["field-off-ink", "field-off"],
      // The dancer picker keeps the toolbar's own background.
      ["ink", "soft"],
    ])
      expect(
        contrast(color[ink], color[field]),
        `${ink} on ${field}`,
      ).toBeGreaterThanOrEqual(4.5);
  },
);

test("every text field takes its text and background from the theme", () => {
  const rule = css.match(
    /input:where\(\s*:not\(([^)]*)\)\s*\),\s*textarea,\s*select \{([^}]*)\}/,
  )!;
  // A field background would hide these or break their native look.
  expect([...rule[1].matchAll(/type="(\w+)"/g)].map((m) => m[1])).toEqual([
    "checkbox",
    "radio",
    "range",
    "color",
    "file",
  ]);
  expect(rule[2]).toContain("color: var(--field-ink)");
  expect(rule[2]).toContain("background-color: var(--field)");
});

test("no style borrows colors from the browser or device", () => {
  for (const name of readdirSync("src").filter((f) => f.endsWith(".css")))
    expect(read(name), name).not.toMatch(
      /:[^;{}]*\b(field|fieldtext|canvas|canvastext|buttonface|buttontext|graytext)\s*[;}]/i,
    );
});
