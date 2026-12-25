import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import { App } from "../src/App";
import { useEditor } from "../src/editor";
import { sample } from "../src/model";

// The app uses these browser features while loading.
vi.hoisted(() => {
  globalThis.Audio = class {} as never;
});
vi.mock("../src/theme", () => ({
  deviceTheme: { matches: false },
  preferredTheme: null,
}));

/** Server rendering reads the store's initial state. */
function render(state: object = {}) {
  Object.assign(useEditor.getInitialState(), {
    data: sample(),
    past: [],
    future: [],
    ...state,
  });
  return renderToStaticMarkup(createElement(App));
}
const tag = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0];
beforeEach(() => void render());

test("the stage menu offers what the hidden header and list do", () => {
  const html = render(),
    menu = html.slice(html.indexOf('id="stageMenu"'));
  expect(tag(html, "stageMenuOpen")).toMatch(/popoverTarget="stageMenu"/i);
  expect(tag(html, "stageMenuOpen")).toContain('aria-label="More"');
  expect(tag(menu, "removeShort")).toContain("Delete formation 1, Opening V");
  for (const id of ["project", "add", "duplicate", "undo", "redo", "export"]) {
    expect(tag(html, id)).toBeDefined();
    expect(tag(menu, id + "Short")).toBeDefined();
  }
});

test("undo and redo in the menu follow the history", () => {
  const empty = render();
  expect(tag(empty, "undoShort")).toContain("disabled");
  expect(tag(empty, "redoShort")).toContain("disabled");
  const edited = render({ past: [sample()] });
  expect(tag(edited, "undoShort")).not.toContain("disabled");
  expect(tag(edited, "redoShort")).toContain("disabled");
});

// Layout itself needs a browser. This keeps the class names it relies on, which
// live in other files, from drifting apart.
test("the layout for small phones matches the names the tools use", () => {
  const css = readFileSync("src/compact.css", "utf8"),
    source = [
      "App",
      "SelectionTools",
      "PathTools",
      "TimelineView",
      "LoopControls",
      "MarkerLayer",
      "CueLayer",
      "CountLayer",
    ]
      .map((name) => readFileSync(`src/${name}.tsx`, "utf8"))
      .join("\n");
  for (const name of [
    "selectionBar",
    "transformBar",
    "moveTools",
    "stageInfo",
  ]) {
    expect(css).toContain("." + name);
    expect(source).toContain(`className="${name}"`);
  }
  for (const id of [
    "timeline",
    "wave",
    "loopBar",
    "markerLane",
    "cueLane",
    "countLane",
  ]) {
    expect(css).toContain("#" + id);
    expect(source).toContain(`id="${id}"`);
  }
});

test("the cast and music buttons retain names without visible text", () => {
  const html = render({ track: null });
  expect(tag(html, "cast")).toContain('aria-label="8 dancers"');
  expect(tag(html, "music")).toContain('aria-label="Import music"');
  const loaded = render({ track: new File([], "Song.wav") });
  expect(tag(loaded, "music")).toContain('aria-label="Music: Song.wav"');
});

test("the formation menu groups the same actions at every width", () => {
  const html = render();
  const menu = html.slice(
    html.indexOf('id="formationMenu"'),
    html.indexOf("</aside>"),
  );
  expect(menu).toContain('aria-label="Formation actions"');
  for (const id of ["duplicate", "split", "range", "removeFormation"]) {
    expect(tag(menu, id)).toBeDefined();
  }
});

test("dancers appear with their stage colors before saved crews", () => {
  const html = render({ panel: "cast" });
  const roster = html.slice(
    html.indexOf('class="roster"'),
    html.indexOf('id="crewsHeading"'),
  );
  for (const dancer of sample().dancers) {
    expect(roster).toContain(dancer.name);
    expect(roster).toContain("background-color:" + dancer.color);
  }
  useEditor.getInitialState().panel = null;
});

test("the longest toolbars can grow instead of covering the header", () => {
  const css = readFileSync("src/style.css", "utf8");
  const rule = css.match(/\.tools:has\(\.transformBar\) \{([^}]*)\}/)![1];
  expect(rule).toContain("min-height:");
  expect(rule).not.toMatch(/(^|[^-])height:/);
});
