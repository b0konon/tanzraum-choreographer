import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Modal } from "../src/Modal";
import { Avatar } from "../src/shared";
import { LengthNote } from "../src/VideoFields";

const modal = (part: Partial<Parameters<typeof Modal>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(Modal, { title: "Title", children: "Content", ...part }),
  );
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>([^<]*)/g)].map(([, tag, text]) => ({
    id: tag.match(/ id="(\w+)"/)?.[1],
    name: tag.match(/aria-label="([^"]*)"/)?.[1] ?? text,
    text,
  }));

test("a dialog whose changes count at once is done, never cancelled", () => {
  expect(buttons(modal())).toEqual([
    { id: "submit", name: "Done", text: "Done" },
  ]);
});

test("a dialog that saves can be cancelled and names its action in full", () => {
  expect(buttons(modal({ label: "Save", fullLabel: "Save stage" }))).toEqual([
    { id: "close", name: "Cancel", text: "Cancel" },
    { id: "submit", name: "Save stage", text: "Save" },
  ]);
});

test("a dialog without an action only closes", () => {
  expect(buttons(modal({ label: null }))).toEqual([
    { id: "close", name: "Close", text: "Close" },
  ]);
});

test("the bar comes before what scrolls, and what stays in view after it", () => {
  const html = modal({ foot: createElement("footer") });
  const places = ['class="sheetBar"', 'class="sheetBody"', "<footer"].map(
    (part) => html.indexOf(part),
  );
  expect(places).not.toContain(-1);
  expect(places).toEqual([...places].sort((a, b) => a - b));
});

test("initials take the ink that can be read on the dancer's color", () => {
  const avatar = (name: string, color: string) =>
    renderToStaticMarkup(createElement(Avatar, { name, color }));
  expect(avatar("Mia", "#0b7a70")).toMatch(/color:white"[^>]*>M</);
  expect(avatar(" Zoe", "#f5d90a")).toMatch(/color:black"[^>]*>Z</);
  // Names can start with a character of two code units.
  expect(avatar("💃 Ana", "#0b7a70")).toContain(">💃<");
});

test("the video says beforehand which part has no picture or no music", () => {
  const note = (song: number, total: number) =>
    renderToStaticMarkup(createElement(LengthNote, { song, total }));
  expect(note(200, 48)).toContain(
    "Song 03:20, routine 00:48: the video ends with the last formation",
  );
  expect(note(30, 48)).toContain(
    "Song 00:30, routine 00:48: the last 00:18 of the video are silent.",
  );
  expect(note(48.2, 48)).toBe("");
  // The length is unknown until the file has loaded.
  expect(note(0, 48)).toBe("");
});

test("every stylesheet belongs to a component that still exists", () => {
  const files = readdirSync("src"),
    code = files
      .filter((name) => name.endsWith(".tsx"))
      .map((name) => readFileSync("src/" + name, "utf8"))
      .join("");
  for (const name of files.filter((name) => name.endsWith(".css")))
    expect(code, name).toContain(`"./${name}"`);
});
