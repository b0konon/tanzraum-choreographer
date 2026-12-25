import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { useEditor } from "../src/editor";
import { sample } from "../src/model";
import { SongMarks } from "../src/SongMarks";
import { Transport } from "../src/Transport";

vi.hoisted(() => {
  globalThis.Audio = class {} as never;
});
vi.mock("../src/theme", () => ({
  deviceTheme: { matches: false },
  preferredTheme: null,
}));

/** Server rendering reads the store's initial state. */
function render(component: () => unknown, change: object = {}, state = {}) {
  Object.assign(useEditor.getInitialState(), {
    data: { ...sample(), ...change },
    ...state,
  });
  return renderToStaticMarkup(createElement(component as never));
}
const button = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*id="${id}".*?</button>`, "s"))![0];

test("one labelled menu holds sections, cues and counts with their numbers", () => {
  const html = render(SongMarks, {
    markers: [
      { id: "a", name: "Drop", start: 3 },
      { id: "b", name: "Intro", start: 0, end: 8 },
    ],
    cues: undefined,
    counts: [{ id: "c", time: 1, count: 1 }],
  });
  expect(button(html, "songMarks")).toContain("<span>Song marks</span>");
  expect(button(html, "songMarks")).toMatch(/popoverTarget="songMarksMenu"/i);
  const menu = html.slice(html.indexOf('id="songMarksMenu"'));
  for (const [id, name, count] of [
    ["markers", "Sections and bookmarks", 2],
    ["cues", "Step cues", 0],
    ["counts", "Counts", 1],
  ] as const) {
    const entry = button(menu, id);
    expect(entry).toContain('aria-haspopup="dialog"');
    expect(entry).toContain(name);
    expect(entry).toContain(`<small>${count}</small>`);
  }
});

test("the speed menu names the current value and offers all of them", () => {
  const html = render(Transport, {}, { speed: 0.75 });
  expect(button(html, "speed")).toContain(
    'aria-label="Playback speed, 0.75×"',
  );
  const menu = html.slice(html.indexOf('id="speedMenu"')),
    values = menu.slice(0, menu.indexOf("</div>"));
  expect(
    [...values.matchAll(/aria-pressed="(\w+)">([\d.]+)×/g)].map((m) => [
      m[2],
      m[1],
    ]),
  ).toEqual([
    ["0.5", "false"],
    ["0.75", "true"],
    ["1", "false"],
    ["1.25", "false"],
    ["1.5", "false"],
  ]);
  render(Transport, {}, { speed: 1 });
});

test("a missing song stands out from a loaded one", () => {
  expect(button(render(Transport, {}, { track: null }), "music")).toContain(
    'class="missing"',
  );
  const loaded = render(Transport, {}, { track: new File([], "Song.wav") });
  expect(button(loaded, "music")).not.toContain("missing");
  render(Transport, {}, { track: null });
});

// These have to outweigh style.css, which loads after them.
test("the footer's layout matches the names it uses", () => {
  const css = readFileSync("src/transport.css", "utf8"),
    source = ["Transport", "TimelineView", "LoopControls", "SongMarks"]
      .map((name) => readFileSync(`src/${name}.tsx`, "utf8"))
      .join("\n");
  for (const id of ["songMarks", "abLoop", "timingOptions", "zoom", "speed"]) {
    expect(css).toContain("#" + id);
    expect(source).toContain(`id="${id}"`);
  }
  expect(css).not.toMatch(/^\s*\.(transport|time|controls)\b/m);
});
