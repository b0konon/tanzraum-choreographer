import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import { App } from "../src/App";
import { useEditor } from "../src/editor";
import { showList, useLayout } from "../src/layout";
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

test("a menu offers what the header, title and list can hide", () => {
  const html = render(),
    menu = html.slice(
      html.indexOf('id="moreMenu"'),
      html.indexOf('class="saveState"'),
    );
  expect(tag(html, "more")).toMatch(/popoverTarget="moreMenu"/i);
  expect(tag(html, "more")).toContain('aria-label="More"');
  expect(tag(menu, "removeFormationShort")).toContain(
    "Delete formation 1, Opening V",
  );
  for (const id of ["project", "add", "duplicate", "split", "range"].concat([
    "rehearse",
    "quality",
    "export",
  ])) {
    expect(tag(html, id)).toBeDefined();
    expect(tag(menu, id + "Short")).toBeDefined();
  }
  for (const id of ["plans", "listShort", "focusShort"])
    expect(tag(menu, id)).toBeDefined();
});

test("undo and redo follow the history", () => {
  const empty = render();
  expect(tag(empty, "undo")).toContain("disabled");
  expect(tag(empty, "redo")).toContain("disabled");
  const edited = render({ past: [sample()] });
  expect(tag(edited, "undo")).not.toContain("disabled");
  expect(tag(edited, "redo")).toContain("disabled");
});

test("the menu tells whether the project is saved, a failure shows at once", () => {
  const state = (html: string) =>
    html
      .match(/<p class="(saveState[^"]*)">(?:<svg.*?<\/svg>)?([^<]*)/s)!
      .slice(1);
  const name = (html: string) => html.match(/id="project".*?<\/button>/s)![0];
  const saved = render({ status: "Saved locally" });
  expect(state(saved)).toEqual(["saveState", "Saved locally"]);
  expect(name(saved)).not.toContain("<em>");
  const failed = render({ status: "Export to save" });
  expect(state(failed)).toEqual(["saveState failed", "Export to save"]);
  expect(name(failed)).toContain("<em>Export to save</em>");
  render({ status: "Saved locally" });
});

test("the formation list starts closed and opens beside the stage", () => {
  const list = (html: string) => html.match(/<aside[^>]*>/)![0];
  expect(list(render())).toContain("hidden");
  expect(tag(render(), "formations")).toContain('aria-expanded="false"');
  const initial = useLayout.getInitialState();
  initial.list = true;
  const html = render();
  initial.list = false;
  expect(list(html)).not.toContain("hidden");
  expect(tag(html, "formations")).toContain('aria-expanded="true"');
});

test("the formation list is remembered", () => {
  const stored: Record<string, string> = {};
  vi.stubGlobal("localStorage", {
    setItem: (key: string, value: string) => (stored[key] = value),
  });
  showList(true);
  expect(stored).toEqual({ "tanzraum-list": "open" });
  showList(false);
  expect(stored).toEqual({ "tanzraum-list": "closed" });
  vi.unstubAllGlobals();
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
      "GettingStarted",
      "SaveRecovery",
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
    "tracks",
    "guide",
    "saveRecovery",
  ]) {
    expect(css).toContain("." + name);
    expect(source).toContain(`className="${name}"`);
  }
  for (const id of ["wave", "markerLane", "cueLane", "countLane"]) {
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

test("the title and the list have the same formation actions", () => {
  const html = render();
  for (const [group, suffix, end] of [
    ["formationActions", "", 'id="focusMode"'],
    ["listActions", "List", "</aside>"],
  ]) {
    const from = html.indexOf(`class="${group}"`);
    const actions = html.slice(from, html.indexOf(end, from));
    expect(actions).toContain('aria-label="Formation actions"');
    for (const id of ["duplicate", "split", "range", "removeFormation"])
      expect(tag(actions, id + suffix)).toBeDefined();
  }
});

test("the wide layout has the same condition in the script and the styles", () => {
  const [, wide] = readFileSync("src/layout.ts", "utf8").match(
    /const wide =\s*"([^"]+)"/,
  )!;
  for (const name of ["compact", "guide", "delete"])
    expect(readFileSync(`src/${name}.css`, "utf8")).toContain("@media " + wide);
});

test("dancers appear with their stage colors before saved crews", () => {
  const html = render({ panel: "cast" });
  const roster = html.slice(
    html.indexOf('class="roster '),
    html.indexOf('id="crewsHeading"'),
  );
  for (const dancer of sample().dancers) {
    expect(roster).toContain(dancer.name);
    expect(roster).toContain("background-color:" + dancer.color);
  }
  useEditor.getInitialState().panel = null;
});

test("the longest toolbars can grow instead of covering the header", () => {
  const css = readFileSync("src/toolbar.css", "utf8");
  const rule = css.match(/\.toolMode \{([^}]*)\}/)![1];
  expect(rule).toContain("height: auto");
  expect(rule).toContain("min-height:");
});
