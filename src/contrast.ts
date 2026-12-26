const channel = (value: number) =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

/** Relative luminance as WCAG defines it, for "#rrggbb". */
export function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map((at) =>
    channel(parseInt(color.slice(at, at + 2), 16) / 255),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The ink that stays readable on a dancer's color. White where it can be. */
export const inkOn = (color: string) =>
  1.05 / (luminance(color) + 0.05) >= 4.5 ? "white" : "black";
