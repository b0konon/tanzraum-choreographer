import "fake-indexeddb/auto";
import { strToU8, zlibSync } from "fflate";
import { afterEach, expect, test, vi } from "vitest";
import { get, init, listProjects } from "../src/editor";
import { setLanguage } from "../src/i18n";
import { importProject } from "../src/Projects";
import { projectFiles, validateRoutine } from "../src/storage";

afterEach(() => {
  setLanguage("en");
  vi.unstubAllGlobals();
});

type Dancer = [number: number, name: string, x: number, y: number, color?: string];
type Page = {
  title: string;
  dancers: Dancer[];
  comments?: string[];
  heading?: string;
};
const pink = "0.9137255 0.1803922 0.4039216",
  blue = "0 0.4823529 1",
  green = "0.1960784 0.8039216 0.1960784";

/** A font that numbers its characters from 33 on, like Apple's subsets. */
function subset(ranges: boolean) {
  const known: string[] = [];
  const hex = (n: number, size: number) =>
    `<${n.toString(16).padStart(size, "0")}>`;
  return {
    codes(value: string, octal = false) {
      const codes = [...value].map((char) => {
        if (!known.includes(char)) known.push(char);
        const code = 33 + known.indexOf(char),
          raw = String.fromCharCode(code);
        if (octal) return "\\" + code.toString(8).padStart(3, "0");
        return /[()\\]/.test(raw) ? "\\" + raw : raw;
      });
      return codes.join("");
    },
    map() {
      const entries = known.map((char, i) => [
        hex(33 + i, 2),
        hex(char.charCodeAt(0), 4),
      ]);
      const half = Math.ceil(entries.length / 2),
        end = hex(32 + entries.length, 2);
      const body = ranges
        ? [
            `${half} beginbfrange`,
            ...entries.slice(0, half).map(([a, b]) => a + a + b),
            "endbfrange",
            "1 beginbfrange",
            `${hex(33 + half, 2)}${end}[${entries
              .slice(half)
              .map(([, b]) => b)
              .join(" ")}]`,
            "endbfrange",
          ]
        : [
            `${entries.length} beginbfchar`,
            ...entries.map(([a, b]) => a + " " + b),
            "endbfchar",
          ];
      return [
        "begincmap 1 begincodespacerange <00><FF> endcodespacerange",
        ...body,
        "endcmap",
      ].join("\n");
    },
  };
}

/** Draws pages the way ArrangeUs does, on a stage of 6 by 4 squares. */
function pdf(
  pages: Page[],
  {
    square = 50,
    columns = 6,
    rows = 4,
    length = (size: number): number | string => size,
    extra = "",
  } = {},
) {
  const fonts = [subset(true), subset(false), subset(true)],
    objects: (string | { about: string; data: string })[] = [],
    add = (object: (typeof objects)[number]) => objects.push(object);
  const contents = pages.map(({ title, dancers, comments, heading }) => {
    const left = comments ? 266 : 105.6667,
      bottom = 42,
      right = left + columns * square,
      top = bottom + rows * square;
    const say = (
      font: number,
      size: number,
      x: number,
      y: number,
      words: string,
      octal = false,
    ) =>
      `q 1 0 0 -1 0 595 cm BT ${size} 0 0 -${size} ${x} ${595 - y} Tm /TT${font} 1 Tf [ (${fonts[
        font
      ].codes(words.slice(0, 2), octal)}) -7.5 (${fonts[font].codes(
        words.slice(2),
      )}) ] TJ ET Q`;
    const circle = (x: number, y: number, r: number) =>
      `${x + r} ${y} m ${x + r} ${y + r / 2} ${x + r / 2} ${y + r} ${x} ${y + r} c
       ${x - r / 2} ${y + r} ${x - r} ${y + r / 2} ${x - r} ${y} c
       ${x - r} ${y - r / 2} ${x - r / 2} ${y - r} ${x} ${y - r} c
       ${x + r / 2} ${y - r} ${x + r} ${y - r / 2} ${x + r} ${y} c f`;
    const grid = [
      ...Array.from({ length: columns - 1 }, (_, i) => {
        const x = left + (i + 1) * square;
        return `${x} ${bottom} m ${x} ${top} l`;
      }),
      ...Array.from({ length: rows - 1 }, (_, i) => {
        const y = bottom + (i + 1) * square;
        return `${left} ${y} m ${right} ${y} l`;
      }),
    ];
    return [
      "q Q q",
      ...(comments
        ? [
            say(2, 18, 56, 562, heading ?? "KOMMENTARE"),
            ...comments.map((line, i) => say(0, 18, 16, 532 - i * 21, line)),
          ]
        : []),
      "/Cs1 cs 0.149 0.149 0.157 sc",
      `${left} ${bottom} m ${right} ${bottom} l ${right} ${top} l ${left} ${top} l h f`,
      `/Cs2 cs 0.33 sc ${left} ${bottom} ${square} ${rows * square} re f`,
      `1.5 w /Cs2 CS 1 SC q ${grid.join(" ")} S Q`,
      ...dancers.flatMap(([number, name, column, row, color = pink]) => {
        const x = left + column * square,
          y = top - row * square;
        return [
          `/Cs1 cs ${color} sc /Gs4 gs ${circle(x, y, square * 0.35)}`,
          `/Gs5 gs ${circle(x, y, square * 0.25)}`,
          `/Cs2 cs 0 sc ${say(0, 9.5, x - 3, y - 3, String(number))}`,
          `1 sc ${say(0, 8.4, x - 9, y - 20, name, true)}`,
        ];
      }),
      say(1, 25, 339, 564, title),
      say(0, 15, 60, 527, "HINTER DEN KULISSEN"),
      say(0, 15, 384, 20, "PUBLIKUM"),
      "Q",
    ].join("\n");
  });
  const stream = (data: string) => {
    const packed = Buffer.from(zlibSync(strToU8(data, true))).toString("latin1");
    return add({
      about: `<< /Length ${length(packed.length)} /Filter /FlateDecode >>`,
      data: packed,
    });
  };
  const maps = fonts.map((font) => stream(font.map()));
  const styles = ["Regular", "Medium", "Bold"].map((style, i) =>
    add(
      `<< /Type /Font /Subtype /TrueType /BaseFont /AAAAAC+Roboto-${style} /ToUnicode ${maps[i]} 0 R >>`,
    ),
  );
  const resources = add(
    `<< /Font << ${styles.map((id, i) => `/TT${i} ${id} 0 R`).join(" ")} >> >>`,
  );
  const parent = resources + 2 * pages.length + 1;
  const kids = contents.map((content) =>
    add(
      `<< /Type /Page /Parent ${parent} 0 R /Resources ${resources} 0 R /Contents ${stream(content)} 0 R >>`,
    ),
  );
  add(
    `<< /Type /Pages /Count ${kids.length} /Kids [ ${kids.map((id) => id + " 0 R").join(" ")} ] >>`,
  );
  const root = add(`<< /Type /Catalog /Pages ${parent} 0 R >>`);
  const body = objects.map((object, i) => {
    const inner =
      typeof object === "string"
        ? object
        : `${object.about}\nstream\n${object.data}\nendstream`;
    return `${i + 1} 0 obj\n${inner}\nendobj\n`;
  });
  return `%PDF-1.3\n${body.join("")}trailer\n<< /Size ${objects.length + 1} /Root ${root} 0 R ${extra}>>\nstartxref\n0\n%%EOF\n`;
}
const file = (source: string, name = "Sommer.Show.pdf") =>
  new File([new Uint8Array(Buffer.from(source, "latin1"))], name);
const read = async (source: string, name?: string) =>
  (await projectFiles.open(file(source, name))).data;

const pages: Page[] = [
  {
    title: "Anfang",
    dancers: [
      [3, "Zoë", 1.5, 0.5],
      [1, "Jörg Groß", 3, 2, blue],
      [2, "Ümit", 3, 2.25],
      [10, "Bo (b)\\", 5.75, 4, green],
    ],
  },
  {
    title: "Übergang",
    comments: ["1. Ab hier leise, dann", "langsam drehen und", "warten."],
    dancers: [
      [10, "Bo (b)\\", 0, 0, blue],
      [2, "Ümit", 1, 1, green],
      [1, "Jörg Groß", 2, 1, green],
    ],
  },
  {
    title: "Übergang",
    heading: "COMMENTS",
    comments: ["1. Arme", "hoch", "2. Licht aus"],
    dancers: [
      [1, "Jörg Groß", 1, 1, green],
      [2, "Ümit", 2, 1, green],
      [3, "Zoë", 4.5, 3],
      [10, "Bo (b)\\", 5, 1, green],
    ],
  },
];

test("reads stage, dancers, positions, names and comments", async () => {
  setLanguage("de");
  const data = await read(pdf(pages));
  expect(validateRoutine(structuredClone(data))).toEqual(data);
  expect(data.title).toBe("Sommer.Show");
  expect(data.stage).toEqual({ width: 6, depth: 4, speed: 2, spacing: 0.8 });
  // In order of their numbers, not of the drawing.
  expect(data.dancers).toEqual([
    { name: "Jörg Groß", color: "#32cd32" },
    { name: "Ümit", color: "#32cd32" },
    { name: "Zoë", color: "#e92e67" },
    { name: "Bo (b)\\", color: "#32cd32" },
  ]);
  expect(data.forms.map(({ name }) => name)).toEqual([
    "Anfang",
    "Übergang",
    "Übergang",
  ]);
  expect(data.forms.map(({ note }) => note)).toEqual([
    "",
    "Ab hier leise, dann langsam drehen und warten.",
    "1. Arme hoch\n2. Licht aus",
  ]);
  expect(data.forms.map(({ duration, travel }) => [duration, travel])).toEqual([
    [8, 3],
    [8, 3],
    [8, 0],
  ]);
  const at = (x: number, y: number) => [(x / 6) * 100, (y / 4) * 100];
  expect(data.forms[0].points).toEqual([
    at(3, 2),
    at(3, 2.25),
    at(1.5, 0.5),
    at(5.75, 4),
  ]);
  // Number 3 is missing on the second page.
  expect(data.forms[1].points[2]).toEqual(at(1.5, 0.5));
  expect(data.forms[2].points[2]).toEqual(at(4.5, 3));
});

test("keeps the colours of each formation as groups", async () => {
  setLanguage("de");
  const { groups } = await read(pdf(pages));
  expect(groups?.map(({ name, members }) => [name, members])).toEqual([
    ["Anfang: Pink", [1, 2]],
    ["Übergang: Grün", [0, 1]],
    ["Übergang: Grün 2", [0, 1, 3]],
  ]);
  const plain = [0, 1].map((i) => ({
    title: "Probe",
    dancers: [
      [1, "A", i, 1],
      [2, "B", 3, i],
    ] as Dancer[],
  }));
  expect(await read(pdf(plain))).not.toHaveProperty("groups");
  const long = [{ ...pages[0], title: "Lang ".repeat(40) }];
  expect((await read(pdf(long))).groups?.[0].name).toMatch(/^Lang .+: Pink$/);
});

test("takes the stage size from the grid", async () => {
  const data = await read(pdf(pages, { square: 30, columns: 9, rows: 11 }));
  expect(data.stage).toMatchObject({ width: 9, depth: 11 });
  expect(data.forms[0].points[0]).toEqual([(3 / 9) * 100, (2 / 11) * 100]);
});

test("copes with wrong lengths, missing names and titles", async () => {
  const [first] = pages;
  const nameless = pdf(
    [{ title: "", dancers: first.dancers.map(([n, , x, y]) => [n, "", x, y]) }],
    { length: () => 4_000_000_000 },
  );
  const data = await read(nameless, ".pdf");
  expect(data.title).toBe("ArrangeUs import");
  expect(data.forms[0].name).toBe("Formation 1");
  expect(data.dancers.map(({ name }) => name)).toEqual(["1", "2", "3", "10"]);
  expect((await read(pdf(pages, { length: () => 3 }))).forms).toHaveLength(3);
});

test("says why a file can't be read", async () => {
  const good = pdf(pages);
  const problem = (source: string, name?: string) =>
    read(source, name).then(
      () => "",
      (error: Error) => error.name + ": " + error.message,
    );
  const damaged = /^ImportError: This PDF is damaged/,
    foreign = /^ImportError: No ArrangeUs formations/;
  for (const part of [0.01, 0.3, 0.9])
    expect(await problem(good.slice(0, good.length * part))).toMatch(damaged);
  const middle = good.indexOf("stream\n") + 20;
  expect(
    await problem(good.slice(0, middle) + "\0\0\0\0" + good.slice(middle + 4)),
  ).toMatch(damaged);
  expect(await problem(pdf(pages, { extra: "/Encrypt 9 0 R " }))).toMatch(
    /password/,
  );
  expect(await problem(pdf([{ title: "Probe", dancers: [] }]))).toMatch(foreign);
  expect(await problem("%PDF-1.7\nstartxref\n0\n%%EOF")).toMatch(foreign);
  expect(await problem("\x8f\x02\xa1", "Alt.arrus")).toMatch(
    /^ImportError: ArrangeUs encrypts/,
  );
});

test("turns away files that ask for too much work", async () => {
  const wrap = (body: string) => `%PDF-1.3\n${body}\nstartxref\n0\n%%EOF`;
  const bomb = Buffer.from(zlibSync(new Uint8Array(60e6))).toString("latin1");
  const page = (content: string) =>
    wrap(
      `1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
       2 0 obj << /Kids [ 2 0 R 3 0 R 3 0 R ] >> endobj
       3 0 obj << /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> >> endobj
       4 0 obj ${content} endobj 5 0 obj << /ToUnicode 6 0 R >> endobj
       6 0 obj << >> stream\n1 beginbfrange <00><ffffffff><0041> endbfrange\nendstream endobj`,
    );
  for (const source of [
    page(`<< /Filter /FlateDecode >> stream\n${bomb}\nendstream`),
    page("<< >> stream\n/F 1 Tf (a) Tj\nendstream"),
    wrap("1 0 obj [".repeat(200_000)),
    wrap("1 0 obj (".repeat(200_000)),
    wrap("1 0 obj << >> stream ".repeat(200_000)),
    wrap("[".repeat(500_000)),
    wrap(" ".repeat(21e6)),
  ])
    await expect(read(source)).rejects.toMatchObject({ name: "ImportError" });
}, 20_000);

test("imports as a new project and mentions the made-up times once", async () => {
  const alert = vi.fn();
  vi.stubGlobal("alert", alert);
  vi.stubGlobal("window", globalThis);
  await init();
  const before = (await listProjects()).length;
  expect(await importProject(file(pdf(pages), "Neu.PDF"))).toBe(true);
  expect(get().data.title).toBe("Neu");
  expect(await listProjects()).toHaveLength(before + 1);
  expect(alert.mock.calls).toEqual([
    [expect.stringMatching(/8 seconds for now/)],
  ]);
  // Its own format brings the times along, so there is nothing to mention.
  const saved = await projectFiles.save({ data: get().data });
  expect(await importProject(saved)).toBe(true);
  expect(alert).toHaveBeenCalledTimes(1);
  expect(get().data.forms).toHaveLength(3);
  expect(await importProject(file("%PDF-1.3"))).toBe(false);
  expect(await importProject(file("nothing", "a.txt"))).toBe(false);
  expect(alert.mock.calls.slice(1).flat()).toEqual([
    expect.stringMatching(/damaged/),
    expect.stringMatching(/a PDF from ArrangeUs or/),
  ]);
  expect(await listProjects()).toHaveLength(before + 2);
});
