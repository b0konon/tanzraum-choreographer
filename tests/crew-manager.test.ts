import "fake-indexeddb/auto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import {
  CrewEntry,
  crewNameProblem,
  CrewManager,
  failureText,
  renameCrew,
  sameCast,
  updateCrew,
} from "../src/CrewManager";
import { useEditor } from "../src/editor";
import { sample } from "../src/model";
import { library, type Crew } from "../src/storage";

const { dancers } = sample();
const crew = (part: Partial<Crew> = {}): Crew => ({
  id: 1,
  name: "Friday",
  dancers,
  updated: Date.now(),
  ...part,
});
const nothing = () => {};
const entry = (part: object = {}) =>
  renderToStaticMarkup(
    createElement(CrewEntry, {
      crew: crew(),
      crews: [crew()],
      cast: dancers.slice(0, 3),
      mode: "preview",
      onMode: nothing,
      onRename: nothing,
      onUpdate: nothing,
      onDelete: nothing,
      ...part,
    }),
  );
/** Server rendering reads the store's initial state. */
function manager(cast = dancers) {
  useEditor.getInitialState().data = { ...sample(), dancers: cast };
  return renderToStaticMarkup(createElement(CrewManager));
}
const button = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0];

beforeEach(async () => {
  for (const { id } of await library.listCrews()) await library.deleteCrew(id);
});

test("name problems say what to change", () => {
  const crews = [crew(), crew({ id: 2, name: "Élan" })];
  expect(crewNameProblem("  ", crews)).toBe("Enter a name for the crew.");
  expect(crewNameProblem(` ${"x".repeat(80)} `, crews)).toBeNull();
  expect(crewNameProblem("x".repeat(81), crews)).toContain("81");
  expect(crewNameProblem(" fRIDAY ", crews)).toContain("“Friday” already exists");
  expect(crewNameProblem("e\u0301lan", crews)).toContain("“Élan”");
  // Renaming can change only the capitals, but can't take another crew's name.
  expect(crewNameProblem("FRIDAY", crews, 1)).toBeNull();
  expect(crewNameProblem("friday", crews, 2)).not.toContain("update it");
});

test("a cast matches only with the same names, colors and order", () => {
  expect(sameCast(dancers, structuredClone(dancers))).toBe(true);
  expect(sameCast([{ name: "Mia", color: "#ABCDEF" }], [{ name: " Mia ", color: "#abcdef" }])).toBe(true);
  expect(sameCast(dancers, [...dancers].reverse())).toBe(false);
  expect(sameCast(dancers, dancers.slice(1))).toBe(false);
  expect(sameCast(dancers, dancers.map((d) => ({ ...d, color: "#000000" })))).toBe(false);
});

test("nothing in the manager can submit, block or add to the dialog's form", () => {
  const html = [
    manager(),
    entry({ mode: null }),
    ...["preview", "rename", "update", "delete"].map((mode) => entry({ mode })),
  ].join("");
  expect(html).not.toContain("<form");
  for (const tag of html.match(/<button[^>]*>/g)!)
    expect(tag).toContain('type="button"');
  const inputs = html.match(/<input[^>]*>/g)!;
  expect(inputs).toHaveLength(2);
  for (const tag of inputs)
    expect(tag).not.toMatch(/ (name|required|pattern|maxLength)=?/i);
});

test("saving describes the current cast and stops at 60 dancers", () => {
  expect(manager()).toContain("all 8 dancers");
  expect(manager()).toContain("Loading saved crews");
  expect(manager(dancers.slice(0, 1))).toContain("1 dancer on this device");
  expect(button(manager(), "saveCrew")).not.toContain("disabled");
  const big = Array(61).fill(dancers[0]);
  expect(manager(big)).toContain("This cast has 61.");
  expect(button(manager(big), "saveCrew")).toContain("disabled");
});

test("an open crew lists its dancers in order", () => {
  const closed = entry({ mode: null });
  expect(closed).toContain('aria-expanded="false"');
  expect(closed).toContain("8 dancers");
  expect(closed).not.toContain("Dancers in Friday");
  const html = entry();
  expect(html).toContain('aria-expanded="true"');
  expect(html.match(/\d\. \w+/g)).toEqual(dancers.map((d, i) => `${i + 1}. ${d.name}`));
  expect(button(html, "crew-1-update")).not.toContain("disabled");
});

test("updating is unavailable when it can't change anything or won't fit", () => {
  const same = entry({ cast: dancers });
  expect(same).toContain("Matches the current cast.");
  expect(button(same, "crew-1-update")).toMatch(/disabled.*crew-1-note|crew-1-note.*disabled/);
  const big = entry({ cast: Array(61).fill(dancers[0]) });
  expect(big).toContain("The current cast has 61.");
  expect(button(big, "crew-1-update")).toContain("disabled");
});

test("confirmations name the crew and what happens to it", () => {
  const update = entry({ mode: "update" });
  expect(update).toContain("Replace the dancers in “Friday”?");
  expect(update).toContain("The 8 dancers saved now will be replaced by the 3 dancers below.");
  // The list shows the replacement, not the crew's old dancers.
  expect(update.match(/\d\. \w+/g)).toHaveLength(3);
  const remove = entry({ mode: "delete", failure: "The crew no longer exists." });
  expect(remove).toContain("Delete “Friday”?");
  expect(remove).toMatch(/role="alert">The crew no longer exists\./);
  for (const html of [update, remove])
    expect(html).toContain("Your routines keep their dancers.");
});

test("a failed rename is tied to its field", () => {
  const html = entry({ mode: "rename", failure: "Taken" });
  expect(html).toMatch(/<input[^>]*aria-invalid="true"/);
  expect(html).toMatch(/aria-describedby="crew-1-nameProblem"/);
  expect(html).toMatch(/id="crew-1-nameProblem" role="alert">Taken/);
});

test("renaming and updating each keep what another tab changed", async () => {
  const listed = await library.saveCrew("Friday", dancers);
  await library.saveCrew("Friday", dancers.slice(0, 2), listed.id);
  await renameCrew(listed, "Saturday");
  expect(await library.listCrews()).toMatchObject([
    { id: listed.id, name: "Saturday", dancers: dancers.slice(0, 2) },
  ]);
  await updateCrew(listed, dancers.slice(0, 3));
  expect(await library.listCrews()).toMatchObject([
    { id: listed.id, name: "Saturday", dancers: dancers.slice(0, 3) },
  ]);
  await library.deleteCrew(listed.id);
  await expect(renameCrew(listed, "Sunday")).rejects.toThrow(/no longer/);
  await expect(updateCrew(listed, dancers)).rejects.toThrow(/no longer/);
  expect(await library.listCrews()).toEqual([]);
});

test("technical storage errors become advice", () => {
  expect(failureText(Error("A crew with that name already exists."))).toContain("already");
  const full = new DOMException("The current transaction exceeded…", "QuotaExceededError");
  expect(failureText(full)).toContain("free space");
  expect(failureText(new TypeError("x is undefined"))).toContain("try again");
});
