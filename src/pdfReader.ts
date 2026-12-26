import { strFromU8, Unzlib } from "fflate";
import { ImportError } from "./archiveIntegrity";
import { tr } from "./i18n";

/** A name keeps its slash, so that an operator is the only other string. */
export type Value = number | string | Text | Ref | Value[] | Dict;
export type Dict = Map<string, Value>;
type Text = { codes: string };
type Ref = { ref: number };
type Stored = { value: Value; stream?: string };

/** Text runs keep where they start. Shapes only keep their bounding box. */
export type Mark =
  | {
      kind: "text";
      text: string;
      x: number;
      y: number;
      size: number;
      bold: boolean;
    }
  | ({ kind: "fill"; color: string } & Box)
  | ({ kind: "stroke"; lines: Line[] } & Box);
export type Box = { left: number; bottom: number; right: number; top: number };
type Line = [x1: number, y1: number, x2: number, y2: number];

// Far beyond any export, yet a prepared file is turned away within seconds.
const limits = {
  file: 20e6,
  inflated: 32e6,
  steps: 3e6,
  depth: 50,
  pages: 500,
};
export const foreign = () =>
  new ImportError(
    tr(
      "No ArrangeUs formations were found in this PDF. Choose a PDF you exported from ArrangeUs.",
    ),
  );
const damaged = (cause?: unknown) =>
  new ImportError(
    tr("This PDF is damaged or incomplete. Export it from ArrangeUs again."),
    { cause },
  );

// Reading never waits, so two files can't share these.
let steps = 0,
  inflated = 0;
function spend(count = 1) {
  if ((steps += count) > limits.steps) throw foreign();
}

// PDF objects, page contents and character maps all share this syntax.
const lexeme =
  /[\0\t\n\f\r ]+|%[^\r\n]*|\/[^\0\t\n\f\r ()<>[\]{}/%]*|<<|>>|<[\da-fA-F\0\t\n\f\r ]*>|[^\0\t\n\f\r ()<>[\]{}/%]+|[^]/y;
const escapes: Record<string, string> = {
  n: "\n",
  r: "\r",
  t: "\t",
  b: "\b",
  f: "\f",
  "\n": "",
  "\r": "",
};
/** Reads a string in brackets from behind its opening one. */
function literal(source: string, at: number): [Text, number] {
  let codes = "",
    depth = 1;
  while (at < source.length) {
    const char = source[at++];
    if (char === "(") depth++;
    if (char === ")" && !--depth) break;
    if (char !== "\\") {
      codes += char;
      continue;
    }
    const octal = /^[0-7]{1,3}/.exec(source.slice(at, at + 3))?.[0],
      next = source[at] ?? "";
    codes += octal
      ? String.fromCharCode(parseInt(octal, 8) & 255)
      : (escapes[next] ?? next);
    at += octal?.length ?? (source.startsWith("\r\n", at) ? 2 : 1);
  }
  return [{ codes }, at];
}
function hexadecimal(word: string): Text {
  const digits = word.replace(/[^\da-f]/gi, "");
  let codes = "";
  for (let i = 0; i < digits.length; i += 2)
    codes += String.fromCharCode(
      parseInt(digits.slice(i, i + 2).padEnd(2, "0"), 16),
    );
  return { codes };
}
function dictionary(items: Value[]): Dict {
  const entries: Dict = new Map();
  for (let i = 0; i + 1 < items.length; i += 2)
    if (typeof items[i] === "string")
      entries.set(items[i] as string, items[i + 1]);
  return entries;
}
/** Yields each value and operator, and where it ends. */
function* read(source: string, at = 0): Generator<[Value, number]> {
  const open: Value[][] = [];
  while (at < source.length) {
    spend();
    lexeme.lastIndex = at;
    const word = lexeme.exec(source)![0];
    at += word.length;
    let value: Value;
    if (/[\0\t\n\f\r %]/.test(word[0])) continue;
    if (word === "[" || word === "<<") {
      if (open.push([]) > limits.depth) throw damaged();
      continue;
    }
    if (word === "]" || word === ">>") {
      const items = open.pop();
      if (!items) continue;
      value = word === "]" ? items : dictionary(items);
    } else if (word === "(") [value, at] = literal(source, at);
    else if (word[0] === "<" && word !== "<") value = hexadecimal(word);
    else
      value =
        /[-+.\d]/.test(word[0]) && Number.isFinite(+word) ? +word : word;
    const items = open.at(-1);
    if (!items) yield [value, at];
    else {
      if (value === "R" && items.length > 1)
        value = { ref: Number(items.splice(-2)[0]) };
      items.push(value);
    }
  }
}

function inflate(stream: string) {
  const data = Uint8Array.from(stream, (char) => char.charCodeAt(0)),
    parts: string[] = [],
    size = 1 << 14;
  const unzlib = new Unzlib((part) => {
    if ((inflated += part.length) > limits.inflated) throw foreign();
    parts.push(strFromU8(part, true));
  });
  // Small bites, because one can grow a thousandfold before it is counted.
  for (let at = 0; at < data.length; at += size)
    unzlib.push(data.subarray(at, at + size), at + size >= data.length);
  return parts.join("");
}

/** Finds the objects in file order. A later one replaces an earlier one. */
function objects(source: string) {
  const found = new Map<number, Stored>(),
    header = /(\d{1,9})[\t\n\r ]{1,4}\d{1,5}[\t\n\r ]{1,4}obj/g;
  for (let match; (match = header.exec(source)); ) {
    const { value: step } = read(source, header.lastIndex).next();
    // It never ends, so there is nothing left behind it.
    if (!step) break;
    const [value, end] = step,
      stored: Stored = { value };
    header.lastIndex = end;
    found.set(+match[1], stored);
    const start = /^[\t\n\r ]{0,4}stream\r?\n?/.exec(source.slice(end, end + 16));
    if (!(value instanceof Map) || !start) continue;
    const from = end + start[0].length,
      length = value.get("/Length");
    let to = typeof length === "number" ? from + length : NaN;
    // The length can be wrong, or stored in another object.
    if (!/^[\t\n\r ]{0,4}endstream/.test(source.slice(to || 0, to + 16)))
      to = source.indexOf("endstream", from);
    if (to < from) break;
    stored.stream = source.slice(from, to);
    header.lastIndex = to;
  }
  return found;
}

type Font = { width: number; chars: Map<number, string>; bold: boolean };
const code = (codes: string) =>
  [...codes].reduce((sum, char) => sum * 256 + char.charCodeAt(0), 0);
/** Characters are UTF-16 in the map. `offset` counts on from the last one. */
function unicode(codes: string, offset = 0) {
  let text = "";
  for (let i = 0; i + 1 < codes.length && i < 32; i += 2)
    text += String.fromCharCode(
      code(codes.slice(i, i + 2)) + (i + 2 >= codes.length ? offset : 0),
    );
  return text;
}
function characters(source: string): Omit<Font, "bold"> {
  const chars: Font["chars"] = new Map();
  let width = 1,
    items: Value[] = [];
  const codes = (value?: Value) =>
    typeof value === "object" && "codes" in value ? value.codes : "";
  for (const [value] of read(source)) {
    if (typeof value !== "string" || value[0] === "/") {
      items.push(value);
      continue;
    }
    if (value === "endcodespacerange") width = codes(items[0]).length || 1;
    if (value === "endbfchar")
      for (let i = 0; i + 1 < items.length; i += 2)
        chars.set(code(codes(items[i])), unicode(codes(items[i + 1])));
    if (value === "endbfrange")
      for (let i = 0; i + 2 < items.length; i += 3) {
        const [from, to] = [items[i], items[i + 1]].map((v) => code(codes(v))),
          target = items[i + 2];
        for (let at = from; at <= to; at++) {
          spend();
          chars.set(
            at,
            Array.isArray(target)
              ? unicode(codes(target[at - from]))
              : unicode(codes(target), at - from),
          );
        }
      }
    items = [];
  }
  return { width, chars };
}

type Matrix = [number, number, number, number, number, number];
const identity: Matrix = [1, 0, 0, 1, 0, 0];
const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];
/** Takes any colour space with one or three parts for grey or RGB. */
function hex(parts: number[]) {
  const rgb = parts.length === 3 ? parts : Array<number>(3).fill(parts[0] || 0);
  return (
    "#" +
    rgb
      .map((part) =>
        Math.round(Math.min(1, Math.max(0, part)) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

/** Follows a page's drawing and lists its marks in the order they appear. */
function draw(source: string, fontNamed: (name: string) => Font | undefined) {
  const marks: Mark[] = [],
    saved: (typeof state)[] = [];
  let state = {
      matrix: identity,
      color: "#000000",
      font: undefined as Font | undefined,
      size: 1,
    },
    textLine = identity,
    items: Value[] = [],
    box: Box | null = null,
    lines: Line[] = [],
    from = [0, 0],
    start = from;
  const numbers = () => items.filter((item) => typeof item === "number");
  const matrixOf = (values: number[]) =>
    values.length === 6 ? (values as Matrix) : identity;
  function visit(x = 0, y = 0) {
    const [a, b, c, d, e, f] = state.matrix,
      point = [x * a + y * c + e, x * b + y * d + f];
    box = {
      left: Math.min(box?.left ?? Infinity, point[0]),
      bottom: Math.min(box?.bottom ?? Infinity, point[1]),
      right: Math.max(box?.right ?? -Infinity, point[0]),
      top: Math.max(box?.top ?? -Infinity, point[1]),
    };
    return point;
  }
  function lineTo(to: number[]) {
    lines.push([from[0], from[1], to[0], to[1]]);
    from = to;
  }
  function paint(kind: "fill" | "stroke" | null) {
    if (box && kind === "fill") marks.push({ kind, color: state.color, ...box });
    if (box && kind === "stroke") marks.push({ kind, lines, ...box });
    box = null;
    lines = [];
  }
  function show(values: Value[]) {
    const { font, size } = state;
    if (!font) return;
    let text = "";
    for (const value of values) {
      if (typeof value !== "object" || !("codes" in value)) continue;
      spend(value.codes.length);
      for (let i = 0; i < value.codes.length; i += font.width)
        text += font.chars.get(code(value.codes.slice(i, i + font.width))) ?? "";
    }
    const [a, b, c, d, x, y] = multiply(textLine, state.matrix),
      height = size * Math.sqrt(Math.abs(a * d - b * c)),
      last = marks.at(-1);
    // A line comes in several pieces if one font lacks some of its characters.
    if (
      last?.kind === "text" &&
      Math.abs(last.y - y) < 0.1 &&
      Math.abs(last.size - height) < 0.1 &&
      x >= last.x
    )
      last.text += text;
    else
      marks.push({ kind: "text", text, x, y, size: height, bold: font.bold });
  }
  for (const [value] of read(source)) {
    if (typeof value !== "string" || value[0] === "/") {
      items.push(value);
      continue;
    }
    const n = numbers();
    switch (value) {
      case "q":
        saved.push({ ...state });
        break;
      case "Q":
        state = saved.pop() ?? state;
        break;
      case "cm":
        state.matrix = multiply(matrixOf(n), state.matrix);
        break;
      case "cs":
        state.color = "#000000";
        break;
      case "sc":
      case "scn":
      case "g":
      case "rg":
        state.color = hex(n);
        break;
      case "m":
        start = from = visit(...n);
        break;
      case "l":
        lineTo(visit(...n));
        break;
      // The end points are enough for circles, which meet their box there.
      case "c":
      case "v":
      case "y":
        from = visit(...n.slice(-2));
        break;
      case "h":
        lineTo(start);
        break;
      case "re": {
        const [x, y, width, height] = n;
        start = from = visit(x, y);
        lineTo(visit(x + width, y));
        lineTo(visit(x + width, y + height));
        lineTo(visit(x, y + height));
        lineTo(start);
        break;
      }
      case "f":
      case "F":
      case "f*":
      case "B":
      case "B*":
      case "b":
      case "b*":
        paint("fill");
        break;
      case "S":
      case "s":
        paint("stroke");
        break;
      case "n":
        paint(null);
        break;
      case "BT":
        textLine = identity;
        break;
      case "Tm":
        textLine = matrixOf(n);
        break;
      case "Td":
      case "TD":
        textLine = multiply([1, 0, 0, 1, n[0] || 0, n[1] || 0], textLine);
        break;
      case "Tf":
        state.font = fontNamed(String(items[0]));
        state.size = n[0] || 0;
        break;
      case "Tj":
        show(items);
        break;
      case "TJ":
        show(Array.isArray(items[0]) ? items[0] : []);
        break;
    }
    items = [];
  }
  return marks;
}

function openPages(source: string) {
  // Quartz ends a file with these. Without them the rest is missing too.
  if (!source.slice(-2048).includes("startxref")) throw damaged();
  if (source.includes("/Encrypt"))
    throw new ImportError(
      tr(
        "This PDF is protected with a password. Export it from ArrangeUs again without one.",
      ),
    );
  const stored = objects(source);
  function resolve(value?: Value) {
    for (let hops = 0; hops < 9; hops++) {
      if (typeof value !== "object" || !("ref" in value)) break;
      value = stored.get(value.ref)?.value;
    }
    return value;
  }
  const entries = (value?: Value) => {
    const found = resolve(value);
    return found instanceof Map ? found : (new Map() as Dict);
  };
  function content(value?: Value): string {
    if (typeof value !== "object" || !("ref" in value)) return "";
    spend();
    const { value: about, stream = "" } = stored.get(value.ref) ?? {};
    const filter = [resolve(entries(about).get("/Filter")) ?? []].flat();
    if (!filter.length) return stream;
    return filter.length === 1 && filter[0] === "/FlateDecode"
      ? inflate(stream)
      : "";
  }
  const fonts = new Map<Value, Font>();
  function font(value?: Value) {
    const about = entries(value);
    let found = fonts.get(about);
    if (!found) {
      found = {
        ...characters(content(about.get("/ToUnicode"))),
        bold: /bold/i.test(String(resolve(about.get("/BaseFont")))),
      };
      fonts.set(about, found);
    }
    return found;
  }

  const pages: Mark[][] = [],
    visited = new Set<Dict>();
  const root = [...stored.values()]
    .reverse()
    .find(
      ({ value }) => value instanceof Map && value.get("/Type") === "/Catalog",
    );
  const waiting: { node: Dict; resources?: Value }[] = [
    { node: entries(entries(root?.value).get("/Pages")) },
  ];
  for (let next; (next = waiting.pop()); ) {
    const { node } = next;
    if (visited.has(node)) continue;
    visited.add(node);
    const resources = node.get("/Resources") ?? next.resources,
      kids = resolve(node.get("/Kids"));
    if (Array.isArray(kids)) {
      for (const kid of [...kids].reverse())
        waiting.push({ node: entries(kid), resources });
      continue;
    }
    if (pages.length === limits.pages) throw foreign();
    const named = entries(entries(resources).get("/Font")),
      contents = node.get("/Contents"),
      parts = resolve(contents);
    pages.push(
      draw(
        (Array.isArray(parts) ? parts : [contents]).map(content).join("\n"),
        (name) => (named.has(name) ? font(named.get(name)) : undefined),
      ),
    );
  }
  return pages;
}

/**
 * Lists what each page of a PDF draws. Reads only what Apple's PDF writer
 * uses, and gives up on a file that asks for too much work.
 */
export function readPages(bytes: Uint8Array) {
  if (bytes.length > limits.file) throw foreign();
  steps = inflated = 0;
  try {
    return openPages(strFromU8(bytes, true));
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw damaged(error);
  }
}
