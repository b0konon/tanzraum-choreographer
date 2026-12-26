import { defaultStage } from "./formations";
import { tr } from "./i18n";
import { groupError, type DancerGroup, type Point, type Routine } from "./model";
import { foreign, readPages, type Box, type Mark } from "./pdfReader";

type Spot = { x: number; y: number; name: string; color: string };
type Page = {
  name: string;
  note: string;
  columns: number;
  rows: number;
  spots: Map<number, Spot>; // By the number ArrangeUs gives each dancer.
};
type Fill = Extract<Mark, { kind: "fill" }>;
type Text = Extract<Mark, { kind: "text" }>;

// Keep the project small enough to check and show quickly.
const mostDancers = 200,
  mostGroups = 200;

const width = (box: Box) => box.right - box.left;
const height = (box: Box) => box.top - box.bottom;
const middle = (box: Box) => [
  (box.left + box.right) / 2,
  (box.bottom + box.top) / 2,
];
const clean = (text: string) =>
  text
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()
    .normalize();
const named = (text: string) => clean(text).slice(0, 80).trim();
/** PDF numbers are off by up to a few millionths of a square. */
const round = (value: number) => Math.round(value * 1000) / 1000;

/** Counts squares across one side. Edges that cut a square off count partly. */
function squares(from: number, to: number, lines: number[]) {
  const edges = [from, ...lines.sort((a, b) => a - b), to];
  const square = Math.max(...edges.slice(1).map((edge, i) => edge - edges[i]));
  return Math.round(((to - from) / square) * 100) / 100;
}
function gridOf(marks: Mark[], stage: Box) {
  const across: number[] = [],
    down: number[] = [],
    near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  for (const mark of marks) {
    if (mark.kind !== "stroke") continue;
    for (const [x1, y1, x2, y2] of mark.lines) {
      if (
        near(x1, x2) &&
        x1 > stage.left &&
        x1 < stage.right &&
        near(Math.min(y1, y2), stage.bottom) &&
        near(Math.max(y1, y2), stage.top)
      )
        across.push(x1);
      if (
        near(y1, y2) &&
        y1 > stage.bottom &&
        y1 < stage.top &&
        near(Math.min(x1, x2), stage.left) &&
        near(Math.max(x1, x2), stage.right)
      )
        down.push(y1);
    }
  }
  return {
    columns: squares(stage.left, stage.right, across),
    rows: squares(stage.bottom, stage.top, down),
    drawn: across.length + down.length > 0,
  };
}

/** Joins wrapped lines. Several comments are numbered and get a line each. */
function noteOf(lines: string[]) {
  const comments: string[] = [];
  for (const line of lines)
    if (!comments.length || line.startsWith(`${comments.length + 1}. `))
      comments.push(line);
    else comments[comments.length - 1] += " " + line;
  if (comments.length === 1) comments[0] = comments[0].replace(/^1\. /, "");
  return comments.map(clean).join("\n");
}

function readPage(marks: Mark[]): Page | null {
  let stage: Fill | undefined;
  for (const mark of marks)
    if (
      mark.kind === "fill" &&
      (!stage || width(mark) * height(mark) > width(stage) * height(stage))
    )
      stage = mark;
  if (!stage || !(width(stage) > 0) || !(height(stage) > 0)) return null;
  const { columns, rows, drawn } = gridOf(marks, stage);
  if (!drawn) return null;

  const spots: Page["spots"] = new Map(),
    used = new Set<Mark>();
  // Each dancer is a pale circle, a smaller one, their number and their name.
  // The name is there even where another dancer hides it.
  marks.forEach((outer, i) => {
    const [inner, number, name] = marks.slice(i + 1, i + 4);
    if (
      outer.kind !== "fill" ||
      inner?.kind !== "fill" ||
      number?.kind !== "text" ||
      !/^\d{1,4}$/.test(number.text.trim())
    )
      return;
    const [x, y] = middle(inner),
      size = width(outer),
      close = (a: number, b: number) => Math.abs(a - b) < size / 10;
    if (
      width(inner) >= size ||
      !close(width(inner), height(inner)) ||
      !middle(outer).every((value, axis) => close(value, [x, y][axis]))
    )
      return;
    used.add(number);
    const label =
      name?.kind === "text" && Math.abs(name.y - y) < 1.5 * size ? name : null;
    if (label) used.add(label);
    spots.set(+number.text, {
      x: round(((x - stage.left) / width(stage)) * columns),
      y: round(((stage.top - y) / height(stage)) * rows),
      name: named(label?.text ?? ""),
      color: inner.color,
    });
  });
  if (!spots.size) return null;

  const texts = marks.filter(
    (mark): mark is Text => mark.kind === "text" && !used.has(mark),
  );
  // Only the title is this large. It can take more than one line.
  const titles = texts.filter(({ y, size }) => y > stage.top && size >= 20),
    largest = Math.max(...titles.map(({ size }) => size));
  const beside = texts.filter(({ x, size }) => x < stage.left && size < 20),
    heading = beside.find(({ bold }) => bold),
    lines = beside.filter(
      ({ y, size }) =>
        heading && y < heading.y && Math.abs(size - heading.size) < 0.5,
    );
  return {
    name: named(
      titles
        .filter(({ size }) => size > largest - 0.5)
        .map(({ text }) => text)
        .join(" "),
    ),
    note: noteOf(lines.map(({ text }) => text.trim())),
    columns,
    rows,
    spots,
  };
}

// The first ones are colours ArrangeUs offers. A colour gets the nearest name.
const shades = [
  ["Pink", "e92e67", "ff69b4", "ffc0cb"],
  ["Yellow", "f9e400", "f9fe10", "fff59d"],
  ["Blue", "007bff", "0000ff", "1a237e"],
  ["Orange", "fd7e14"],
  ["Green", "32cd32", "008000", "1b5e20"],
  ["Mint", "a6d9cd"],
  ["Purple", "a276ef", "800080"],
  ["Light blue", "99e5ff"],
  ["Red", "c22b3a", "ff0000", "800000"],
  ["Apricot", "ffb599"],
  ["Turquoise", "20b2aa", "00e5ff"],
  ["Brown", "795548", "5d3a1a"],
  ["Black", "000000"],
  ["Grey", "808080", "bdbdbd"],
  ["White", "ffffff"],
] as const;
const parts = (color: string) =>
  [0, 2, 4].map((i) => parseInt(color.slice(i, i + 2), 16));
function colorWord(color: string) {
  const wanted = parts(color.slice(1));
  let best: (typeof shades)[number][0] = "Grey",
    least = Infinity;
  for (const [word, ...examples] of shades)
    for (const example of examples) {
      const far = parts(example).reduce(
        (sum, part, i) => sum + (part - wanted[i]) ** 2,
        0,
      );
      if (far < least) [best, least] = [word, far];
    }
  return tr(best);
}

/** ArrangeUs can recolour dancers in each formation. Groups keep who matched. */
function groupsOf(pages: Page[], numbers: number[]) {
  const groups: DancerGroup[] = [],
    seen = new Set<string>();
  const colors = pages.flatMap(({ spots }) =>
    [...spots.values()].map(({ color }) => color),
  );
  if (new Set(colors).size < 2) return groups;
  for (const { name, spots } of pages) {
    const sets = new Map<string, number[]>();
    numbers.forEach((number, i) => {
      const color = spots.get(number)?.color;
      if (!color) return;
      if (!sets.has(color)) sets.set(color, []);
      sets.get(color)!.push(i);
    });
    for (const [color, members] of sets) {
      if (members.length < 2 || seen.has(members.join())) continue;
      if (groups.length === mostGroups) return groups;
      seen.add(members.join());
      const word = colorWord(color);
      // Formations can share a name, and similar colours a word.
      for (let copy = 1; ; copy++) {
        const end = `: ${word}${copy > 1 ? " " + copy : ""}`,
          group = {
            id: crypto.getRandomValues(new Uint32Array(4)).join("-"),
            name: name.slice(0, 80 - end.length).trim() + end,
            members,
          };
        if (groupError(group, numbers.length, groups)) continue;
        groups.push(group);
        break;
      }
    }
  }
  return groups;
}

function mostFrequent(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

/** Turns a PDF exported from ArrangeUs into a routine without music. */
export function readArrangeUs(bytes: Uint8Array, filename: string): Routine {
  const pages = readPages(bytes)
    .map(readPage)
    .filter((page) => page !== null);
  const numbers = [
    ...new Set(pages.flatMap(({ spots }) => [...spots.keys()])),
  ].sort((a, b) => a - b);
  if (!numbers.length || numbers.length > mostDancers) throw foreign();
  pages.forEach((page, i) => (page.name ||= tr("Formation {0}", i + 1)));

  /** Someone missing from a page stays where they were, or will be next. */
  function pointOf(number: number, index: number): Point {
    const percent = (value: number, size: number) =>
      Math.min(100, Math.max(0, (value / size) * 100));
    for (let far = 0; ; far++)
      for (const page of [pages[index - far], pages[index + far]]) {
        const spot = page?.spots.get(number);
        if (spot)
          return [percent(spot.x, page.columns), percent(spot.y, page.rows)];
      }
  }
  const groups = groupsOf(pages, numbers);
  return {
    title: clean(filename.replace(/\.[^.]*$/, "")) || tr("ArrangeUs import"),
    stage: { ...defaultStage, width: pages[0].columns, depth: pages[0].rows },
    dancers: numbers.map((number) => {
      const spots = pages.flatMap(({ spots }) => spots.get(number) ?? []);
      return {
        name: spots.find(({ name }) => name)?.name ?? String(number),
        color: mostFrequent(spots.map(({ color }) => color)),
      };
    }),
    forms: pages.map(({ name, note }, i) => ({
      name,
      note,
      points: numbers.map((number) => pointOf(number, i)),
      duration: 8,
      travel: i === pages.length - 1 ? 0 : 3,
    })),
    ...(groups.length > 0 && { groups }),
  };
}
