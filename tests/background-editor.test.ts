import "fake-indexeddb/auto";
import { createElement, createRef, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../src/App";
import {
  BackgroundDialog,
  backgroundFailure,
  sameBackground,
  saveBackground,
} from "../src/BackgroundEditor";
import { Dialogs } from "../src/Dialogs";
import { get, historyStep, init, listProjects, open, set, useEditor } from "../src/editor";
import { sample, type StageBackground } from "../src/model";
import { ObstacleDialog } from "../src/ObstacleEditor";
import { gridStep } from "../src/StageBackdrop";
import { library } from "../src/storage";

// The app uses these browser features while loading.
vi.hoisted(() => {
  globalThis.Audio = class {} as never;
});
vi.mock("../src/theme", () => ({
  deviceTheme: { matches: false },
  preferredTheme: null,
}));

const background: StageBackground = {
  src: "data:image/png;base64,AA",
  opacity: 0.4,
  fit: "contain",
};
const props = { opener: createRef<HTMLButtonElement>(), onClose: () => {} };
/** Server rendering reads the store's initial state. */
function render(element: ReactElement, background?: StageBackground) {
  Object.assign(useEditor.getInitialState(), {
    data: {
      ...sample(),
      background,
      obstacles: [
        { id: "a", name: "Piano", kind: "prop", shape: "rect", x: 50, y: 50, width: 20, height: 20 },
      ],
    },
    panel: get().panel,
  });
  return renderToStaticMarkup(element);
}
const tag = (html: string, id: string) =>
  html.match(new RegExp(`<(?:button|input)[^>]*id="${id}"[^>]*>`))?.[0];

beforeEach(async () => {
  globalThis.alert = () => {};
  await library.create({ data: sample() });
  await init();
});
afterEach(async () => {
  set({ panel: null });
  await listProjects();
});

test("saving takes one undo step and an unchanged background takes none", () => {
  saveBackground(background);
  expect(get().data.background).toEqual(background);
  expect(get().past).toHaveLength(1);
  saveBackground({ ...background });
  expect(get().past).toHaveLength(1);
  saveBackground({ ...background, opacity: 0.8, fit: "cover" });
  expect(get().past).toHaveLength(2);
  saveBackground(undefined);
  expect("background" in get().data).toBe(false);
  historyStep();
  expect(get().data.background).toMatchObject({ opacity: 0.8, fit: "cover" });
  historyStep();
  historyStep();
  expect(get().data.background).toBeUndefined();
});

test("saving from the stage dimensions leaves that dialog open", () => {
  open("dimensions");
  saveBackground(background);
  expect(get().panel).toBe("dimensions");
  open(null);
  saveBackground(undefined);
  expect(get().panel).toBe(null);
});

test("backgrounds differ by image, opacity or fit", () => {
  expect(sameBackground()).toBe(true);
  expect(sameBackground(background)).toBe(false);
  expect(sameBackground(background, { ...background })).toBe(true);
  for (const change of [{ src: "x" }, { opacity: 1 }, { fit: "fill" as const }])
    expect(sameBackground(background, { ...background, ...change })).toBe(false);
});

test("browser errors get a readable message", () => {
  expect(backgroundFailure(Error("Too large."))).toBe("Too large.");
  expect(backgroundFailure(new DOMException("0x8", "NotReadableError"))).toMatch(
    /^Could not read this image/,
  );
});

test("the dialog starts with an image choice only", () => {
  const html = render(createElement(BackgroundDialog, props));
  expect(html).toContain("Choose image");
  expect(tag(html, "backgroundFile")).toContain(
    'accept="image/png,image/jpeg,image/webp"',
  );
  expect(tag(html, "saveBackground")).toContain("disabled");
  expect(html).not.toMatch(/<img|backgroundOpacity|removeBackground/);
});

test("the dialog shows the saved image with its settings", () => {
  const html = render(createElement(BackgroundDialog, props), {
    ...background,
    opacity: 0.55,
    fit: "cover",
  });
  expect(html).toContain('style="opacity:0.55;object-fit:cover"');
  expect(tag(html, "backgroundOpacity")).toMatch(/aria-valuetext="55%".*value="55"/);
  expect(html).toContain('data-fit="cover" aria-pressed="true"');
  expect(html).toContain('data-fit="contain" aria-pressed="false"');
  expect(html).toContain("Replace image");
  expect(tag(html, "saveBackground")).toContain("disabled");
});

test("the stage draws the image below the grid, objects, paths and dancers", () => {
  const html = render(createElement(App), background);
  const stage = html.slice(html.indexOf('id="stage"'));
  const order = ["<img", 'class="stageGrid"', "obstacleLayer", 'id="routes"', 'id="people"'];
  const places = order.map((part) => stage.indexOf(part));
  expect(places).not.toContain(-1);
  expect(places).toEqual([...places].sort((a, b) => a - b));
  expect(tag(html, "stageBackground")).toContain("Stage background, image added");
  expect(render(createElement(App))).not.toContain("<img");
});

test("the props editor shows the image below the objects", () => {
  const html = render(createElement(ObstacleDialog, props), background);
  expect(html.indexOf("<img")).toBeGreaterThan(-1);
  expect(html.indexOf("<img")).toBeLessThan(html.indexOf("obstacleLayer"));
});

test("stage dimensions opens the background too", () => {
  open("dimensions");
  expect(tag(render(createElement(Dialogs, { findings: [] })), "dimensionsBackground")).toContain(
    'aria-haspopup="dialog"',
  );
});

test("grid squares follow the size of the stage", () => {
  const step = (width: number, depth: number) =>
    gridStep({ width, depth, speed: 1, spacing: 1 });
  expect([step(2, 2), step(10, 7), step(12, 50)]).toEqual([0.25, 1, 3]);
});
