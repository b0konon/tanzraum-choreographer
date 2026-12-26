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
  expect(html).toContain('role="switch" aria-checked="true"');
  expect(tag(menu({ badge: 2, status: "two on" }), "x")).toContain(
    'aria-label="View, two on"',
  );
  expect(tag(menu({}), "x")).toContain('aria-label="View"');
});

test("the view menu shows what is on and marks anything unusual", () => {
  const usual = view();
  expect(tag(usual, "grid")).toContain('aria-checked="true"');
  for (const id of ["snap", "ghostPrevious", "ghostNext", "showPaths"])
    expect(tag(usual, id)).toContain('aria-checked="false"');
  expect(tag(usual, "view")).toContain('class="toolMenuButton"');

  const changed = view({ snap: true, ghosts: "next" });
  expect(tag(changed, "snap")).toContain('aria-checked="true"');
  expect(tag(changed, "ghostPrevious")).toContain('aria-checked="false"');
  expect(tag(changed, "ghostNext")).toContain('aria-checked="true"');
  expect(tag(changed, "view")).toContain('class="toolMenuButton active"');
  expect(tag(changed, "view")).toContain(
    "View, Snap dancers to grid, Ghosts of next formation",
  );
  expect(tag(view({ grid: false }), "view")).toContain("View, Grid hidden");
});

test("the main tools have a label in both languages", () => {
  for (const [language, labels] of [
    ["en", ["Select", "Suggest", "Dancers", "Paths", "Stage", "View"]],
    ["de", ["Auswahl", "Vorschläge", "Tänzer", "Wege", "Bühne", "Ansicht"]],
  ] as const) {
    setLanguage(language);
    const tools = part(render(), 'class="tools bar"', 'class="stageRow');
    for (const label of labels)
      expect(tools).toContain(`<span>${label}</span>`);
  }
});

test("only what is switched on looks switched on", () => {
  const html = render();
  for (const id of ["rehearse", "plans", "selectDancers", "suggest", "paths"]) {
    expect(tag(html, id)).not.toMatch(/class="[^"]*\bactive\b/);
    expect(tag(html, id)).not.toContain("aria-pressed");
  }
  // The button's words change instead.
  expect(html).toMatch(/id="focusMode"[^>]*>.*?<span>Full screen<\/span>/s);
});

test("the stage menu holds size, objects and picture", () => {
  const html = render();
  expect(tag(html, "stageTools")).toContain('aria-label="Stage, 10 × 7 m"');
  const menu = part(html, 'id="stageToolsMenu"', 'id="viewMenu"');
  for (const id of ["dimensions", "obstacles", "stageBackground"])
    expect(tag(menu, id)).toBeDefined();
});

test("no id is used twice", () => {
  for (const state of [
    {},
    { data: { ...sample(), forms: [sample().forms[0]] } },
  ]) {
    const ids = [...render(state).matchAll(/ id="([^"]+)"/g)].map(
      ([, id]) => id,
    );
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  }
});

test("warnings are counted and marked beside the stage", () => {
  const data = sample();
  data.forms[0].points = data.forms[0].points.map(() => [50, 50]);
  const html = render({ data });
  expect(tag(html, "quality")).toMatch(/aria-label="\d+ warnings"/);
  expect(tag(html, "quality")).toMatch(/class="[^"]*\bwarn\b/);
});

test("projects offer dark mode beside the language and versions first", () => {
  const html = render({ panel: "project" });
  expect(tag(part(html, "<header", "</header>"), "theme")).toBeUndefined();
  const dialog = part(html, '<dialog id="modal"', "</dialog>");
  for (const id of ["language-en", "themeDevice"])
    expect(tag(dialog, id)).toContain('aria-pressed="true"');
  for (const id of ["language-de", "themeLight", "themeDark"])
    expect(tag(dialog, id)).toContain('aria-pressed="false"');
  // What is chosen for the app and the open project comes before the others.
  const places = ["language-en", "versions", "newProject"].map((id) =>
    dialog.indexOf(`id="${id}"`),
  );
  expect(places).toEqual([...places].sort((a, b) => a - b));
  expect(places).not.toContain(-1);
});
