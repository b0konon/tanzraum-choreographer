import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../src/App";
import { useEditor } from "../src/editor";
import { setLanguage } from "../src/i18n";
import { sample } from "../src/model";
import { ToolMenu, ToolToggle } from "../src/ToolMenu";
import { ViewMenu } from "../src/ViewMenu";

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
    panel: null,
    paths: false,
    ...state,
  });
  return renderToStaticMarkup(createElement(App));
}
const tag = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0];
const part = (html: string, from: string, to: string) =>
  html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));
const view = (props: object = {}) =>
  renderToStaticMarkup(
    createElement(ViewMenu, {
      step: 1,
      grid: true,
      snap: false,
      ghosts: "off",
      onGrid: () => {},
      onSnap: () => {},
      onGhosts: () => {},
      ...props,
    }),
  );
beforeEach(() => void render());
afterEach(() => setLanguage("en"));

test("a menu button opens its menu and reads out its state", () => {
  const menu = (props: object) =>
    renderToStaticMarkup(
      createElement(ToolMenu, {
        id: "x",
        symbol: "eye",
        label: "View",
        children: createElement(ToolToggle, { on: true }, "Grid"),
        ...props,
      }),
    );
  const html = menu({ title: "Stage", badge: "10 × 7 m" });
  expect(tag(html, "x")).toMatch(/popoverTarget="xMenu"/i);
  expect(tag(html, "x")).toContain('aria-label="Stage, 10 × 7 m"');
  expect(html).toMatch(/<div id="xMenu"[^>]*popover="auto"[^>]*role="group"/);
  expect(html).toContain('aria-pressed="true"');
  expect(tag(menu({ badge: 2, status: "two on" }), "x")).toContain(
    'aria-label="View, two on"',
  );
  expect(tag(menu({}), "x")).toContain('aria-label="View"');
});

test("the view menu shows what is on and marks anything unusual", () => {
  const usual = view();
  expect(tag(usual, "grid")).toContain('aria-pressed="true"');
  for (const id of ["snap", "ghostPrevious", "ghostNext", "showPaths"])
    expect(tag(usual, id)).toContain('aria-pressed="false"');
  expect(tag(usual, "view")).toContain('class="toolMenuButton"');

  const changed = view({ snap: true, ghosts: "next" });
  expect(tag(changed, "snap")).toContain('aria-pressed="true"');
  expect(tag(changed, "ghostPrevious")).toContain('aria-pressed="false"');
  expect(tag(changed, "ghostNext")).toContain('aria-pressed="true"');
  expect(tag(changed, "view")).toContain('class="toolMenuButton active"');
  expect(tag(changed, "view")).toContain(
    "View, Snap dancers to grid, Ghosts of next formation",
  );
  expect(tag(view({ grid: false }), "view")).toContain("View, Grid hidden");
});

test("the main tools have a label in both languages", () => {
  for (const [language, labels] of [
    ["en", ["Select", "Suggest", "8 Dancers", "Paths &amp; timing", "View"]],
    ["de", ["Auswahl", "Vorschläge", "8 Tänzer", "Wege &amp; Zeiten", "Ansicht"]],
  ] as const) {
    setLanguage(language);
    const tools = part(render(), 'class="tools"', 'class="stageRow');
    for (const label of labels) expect(tools).toContain(`<span>${label}</span>`);
  }
});

test("only what is switched on looks switched on", () => {
  const html = render();
  for (const id of ["rehearse", "plans", "selectDancers", "suggest", "paths"]) {
    expect(tag(html, id)).not.toMatch(/class="[^"]*\bactive\b/);
    expect(tag(html, id)).not.toContain("aria-pressed");
  }
  expect(tag(html, "focusMode")).toContain('aria-pressed="false"');
});

test("the stage menu below the stage holds size, objects and picture", () => {
  const html = render();
  expect(tag(html, "stageTools")).toContain('aria-label="Stage, 10 × 7 m"');
  const menu = part(html, 'id="stageToolsMenu"', 'id="notes"');
  for (const id of ["dimensions", "obstacles", "stageBackground"])
    expect(tag(menu, id)).toBeDefined();
});

test("the expanded stage reaches the hidden tools exactly once", () => {
  const html = render(),
    menu = part(html, 'id="stageMenu"', 'class="stageRow');
  for (const id of ["project", "plans", "add", "duplicate", "split", "range"])
    expect(tag(menu, id + "Short")).toBeDefined();
  for (const id of ["dimensions", "obstacles", "stageBackground", "quality"])
    expect(tag(menu, id + "Short")).toBeDefined();
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
});

test("warnings are counted and marked below the stage", () => {
  const data = sample();
  data.forms[0].points = data.forms[0].points.map(() => [50, 50]);
  const html = render({ data });
  expect(tag(html, "quality")).toMatch(/aria-label="\d+ warnings"/);
  expect(tag(html, "quality")).toMatch(/class="[^"]*\bwarn\b/);
});

test("projects offer dark mode beside the language and versions first", () => {
  const html = render({ panel: "project" });
  expect(tag(part(html, "<header", "</header>"), "theme")).toBeUndefined();
  const settings = part(html, 'class="appSettings"', 'id="newProject"');
  expect(settings).toContain('id="language"');
  expect(tag(settings, "theme")).toContain('aria-pressed="false"');
  expect(html.indexOf('id="versions"')).toBeLessThan(
    html.indexOf('class="projects"'),
  );
});
