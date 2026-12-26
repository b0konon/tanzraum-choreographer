import { graphemes } from "./canvasText";
import { stageSettings } from "./formations";
import type { Routine } from "./model";

type Stage = Pick<Routine, "forms" | "stage">;

/** Visits everyone's neighbours on the floor. Distances are in metres. */
function eachPair(
  data: Stage,
  visit: (form: number, i: number, j: number, dx: number, dy: number) => void,
) {
  const { width, depth } = stageSettings(data);
  data.forms.forEach(({ points, wings }, form) =>
    points.forEach(([x, y], i) => {
      if (wings?.[i]) return;
      points.forEach(([u, v], j) => {
        if (i === j || wings?.[j]) return;
        visit(form, i, j, ((u - x) * width) / 100, ((v - y) * depth) / 100);
      });
    }),
  );
}

// Circles side by side may nearly touch. One above another leaves a third of
// the distance to the name in between.
const beside = 0.9,
  above = 0.65;
const fits = (dx: number, dy: number, below = above) =>
  Math.max(beside * Math.abs(dx), below * Math.abs(dy));

/**
 * How large a dancer's circle can be, in metres, so that the cast fits at its
 * usual distance. It is the same for the whole routine. Of all the distances to
 * a nearest neighbour, the lowest tenth and the closest pair don't count, so
 * that one tight spot doesn't shrink everybody.
 */
export function markerDiameter(data: Stage, below = above) {
  const people = data.forms[0]?.points.length ?? 0,
    room: number[] = Array(people * data.forms.length).fill(Infinity);
  eachPair(data, (form, i, _, dx, dy) => {
    const at = form * people + i;
    room[at] = Math.min(room[at], fits(dx, dy, below));
  });
  const found = room.filter(Number.isFinite).sort((a, b) => a - b);
  if (!found.length) return Infinity;
  const tenth = Math.max(2, Math.floor(found.length / 10));
  return found[Math.min(tenth, found.length - 1)];
}

/** What markers look like where there is room, in pixels. */
export type Look = {
  size: number; // Of the circle.
  font: number;
  line: number; // Height of the name, relative to its font.
  gap: number; // Between circle and name.
  pad: number; // Left and right of the name together.
  widest: number;
};
export type MarkerFit = {
  size: number;
  /** Whether circles or names had to become smaller than usual. */
  crowded: boolean;
  /** Smaller font sizes for names, or null if they would be unreadable. */
  fonts: (number | undefined)[] | null;
  /** For each formation, the width where a name that is still too long ends. */
  cuts: (number | undefined)[][];
};

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
/** The usual look on a floor of this size, with this many dancers. */
export const markerLook = {
  // Small stages get larger circles for their size, to leave enough to grab.
  editor: (width: number, height: number): Look => ({
    size: clamp(18 + Math.min(width * 0.043, height * 0.061), 26, 54),
    font: clamp(height * 0.033, 12, 14),
    line: 1.35,
    gap: 4,
    pad: 4,
    widest: width * 0.17,
  }),
  // Seen from afar. Large casts get smaller circles.
  rehearsal: (width: number, height: number, dancers: number): Look => {
    const crowd = Math.min(1, Math.sqrt(10 / dancers)),
      size = clamp(
        (14 + Math.min(width * 0.064, height * 0.092)) * crowd,
        26,
        110,
      );
    return {
      size,
      font: clamp(size * 0.19 + 7.5, 13, 28),
      line: 1.3,
      gap: 3,
      pad: 6,
      widest: Math.max(width * 0.13, 50),
    };
  },
};

const smallestCircle = 18, // Its initial is still readable.
  smallestFont = 9,
  shortest = 20; // Leaves at least the first letters of a name.
/** Names in a crowd, matching .crowded in the style sheets. */
export const crowdedName = { line: 1.2, gap: 1, pad: 2 };

/**
 * Fits circles and names to a floor of this width. The names' own widths are in
 * em. Where names couldn't be read any more, circles get their space.
 */
export function fitMarkers(
  data: Stage,
  width: number,
  usual: Look,
  widths: number[],
): MarkerFit {
  const metre = width / stageSettings(data).width,
    room = markerDiameter(data) * metre,
    // Not worth a different look for the last few percent.
    fitted = room * 1.05 < usual.size ? room : usual.size;
  let size = Math.max(Math.min(smallestCircle, usual.size), fitted),
    { font, line, gap, pad } = usual;
  const free = room / above - size,
    // Letters below the line may just touch the next row.
    crowded = size < usual.size || free < gap + font;
  if (crowded) {
    ({ line, gap, pad } = crowdedName);
    font = Math.min(font, (free - gap) / line);
  }
  if (font < smallestFont) {
    size = markerDiameter(data, beside) * metre;
    size = Math.min(usual.size, Math.max(smallestCircle, size));
    return { size, crowded: true, fonts: null, cuts: [] };
  }

  // Who can touch a name of this height, beside it or in the next row.
  const height = font * line,
    reach = size + gap + (crowded ? height - 0.5 : font),
    rivals: {
      form: number;
      i: number;
      j: number;
      share?: number; // For the names of both.
      own?: number; // Between two circles.
      tight: boolean;
    }[] = [];
  eachPair(data, (form, i, j, x, y) => {
    const dx = Math.abs(x) * metre,
      dy = y * metre,
      at = { form, i, j, tight: fits(x, y) * metre < size - 0.5 };
    if (Math.abs(dy) < height) rivals.push({ ...at, share: 2 * dx - 1 });
    // No width would keep a name off a circle right below it. The usual next
    // row is just out of reach.
    if (dy > gap && dy < reach && dx > size / 2)
      rivals.push({ ...at, own: 2 * dx - size - 1 });
  });

  // Smaller type first, the same in the whole routine. Those who stand closer
  // than usual somewhere only get an ellipsis there.
  const fonts = widths.map(() => font);
  for (const { i, j, share, own, tight } of rivals)
    if (!tight)
      fonts[i] = Math.min(
        fonts[i],
        share === undefined
          ? (own! - pad) / widths[i]
          : (share - 2 * pad) / (widths[i] + widths[j]),
      );
  fonts.forEach((n, i) => (fonts[i] = Math.max(smallestFont, n)));
  const long = widths.map((em, i) =>
      Math.min(usual.widest, em * fonts[i] + pad),
    ),
    cuts: MarkerFit["cuts"] = data.forms.map(() => []);
  for (const { form, i, j, share, own } of rivals) {
    const most = own ?? Math.max(share! / 2, share! - long[j]);
    if (long[i] > most + 0.1)
      cuts[form][i] = Math.min(
        cuts[form][i] ?? Infinity,
        Math.max(shortest, most),
      );
  }
  return {
    size,
    crowded,
    fonts: fonts.map((n) => (n < usual.font ? n : undefined)),
    cuts,
  };
}

/** What a circle says. Two letters tell people apart if their names are hidden. */
export function markerInitials(names: string[], hidden: boolean) {
  const letters = names.map((name) => graphemes(name.trim()));
  return letters.map((own, i) => {
    const shared = letters.some((other, j) => i !== j && other[0] === own[0]);
    return own.slice(0, hidden && shared ? 2 : 1).join("");
  });
}
