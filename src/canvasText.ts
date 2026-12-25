// Text and color helpers for printable canvases.
type Context = CanvasRenderingContext2D;

export const ink = "#15162b";
const family = "Inter, system-ui, sans-serif";

export function setFont(ctx: Context, size: number, weight = 400) {
  ctx.font = `${weight} ${size}px ${family}`;
}

const segmenter = globalThis.Intl?.Segmenter && new Intl.Segmenter();

// Keep emoji and combining marks whole.
export function graphemes(text: string) {
  return segmenter
    ? Array.from(segmenter.segment(text), (part) => part.segment)
    : Array.from(text);
}

// Punctuation belongs on the side the paragraph's own script expects.
export function setDirection(ctx: Context, text: string) {
  const letter = text.match(/\p{L}/u)?.[0] ?? "";
  ctx.direction = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(letter)
    ? "rtl"
    : "ltr";
}

// Lines may break after hyphens, and between any two Chinese or Japanese
// characters.
const words =
  /\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}-]*-+|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}-]+/gu;

// The narrowest width that keeps every word whole in the current font.
export function widestWord(ctx: Context, text: string) {
  return Math.max(
    0,
    ...(text.match(words) ?? []).map((word) => ctx.measureText(word).width),
  );
}

// Wraps to the width in the current font. Words that are too long are split,
// and text past the last allowed line ends in an ellipsis.
export function wrapText(
  ctx: Context,
  text: string,
  width: number,
  maxLines = Infinity,
) {
  const fits = (line: string) => ctx.measureText(line).width <= width;
  const lines: string[] = [];
  for (const paragraph of text.trim().split(/\r\n|\r|\n/)) {
    let line = "";
    for (const word of paragraph.match(words) ?? []) {
      if (lines.length > maxLines) break;
      if (!word.trim()) {
        if (line) line += " ";
        continue;
      }
      if (fits(line + word)) {
        line += word;
        continue;
      }
      if (line) lines.push(line.trimEnd());
      line = "";
      if (fits(word)) {
        line = word;
        continue;
      }
      for (const part of graphemes(word)) {
        if (line && !fits(line + part)) {
          lines.push(line);
          line = "";
        }
        line += part;
      }
    }
    lines.push(line.trimEnd());
  }
  const clipped = lines.length > maxLines;
  if (clipped) {
    lines.length = maxLines;
    const last = graphemes(lines[maxLines - 1]);
    while (last.length && !fits(last.join("") + "…")) last.pop();
    lines[maxLines - 1] = last.join("").trimEnd() + "…";
  }
  return { lines, clipped };
}

type RGB = [number, number, number];
const rgb = (color: string) =>
  [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as RGB;

// Relative luminance, as defined by WCAG.
function luminance(color: RGB) {
  const [r, g, b] = color.map((v) =>
    v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: number, b: number) =>
  (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

export function mix(color: string, other: string, amount: number) {
  const a = rgb(color),
    b = rgb(other);
  return (
    "#" +
    a
      .map((v, i) =>
        Math.round(v + (b[i] - v) * amount)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

// Darkens pale colors until lines stand out on white paper.
export function printable(color: string) {
  for (let amount = 0; amount < 1; amount += 0.1) {
    const result = mix(color, ink, amount);
    if (contrast(luminance(rgb(result)), 1) >= 3.5) return result;
  }
  return ink;
}

export function textOn(color: string) {
  const background = luminance(rgb(color));
  return contrast(background, 1) >= contrast(background, luminance(rgb(ink)))
    ? "#ffffff"
    : ink;
}
