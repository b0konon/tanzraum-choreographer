import { afterEach, expect, test } from "vitest";
import { example } from "../src/example";
import { inspectMove, stageSettings } from "../src/formations";
import { setLanguage, type Language } from "../src/i18n";
import { validateRoutine } from "../src/storage";
import { stagePoints } from "../src/wings";

afterEach(() => setLanguage("en"));

/** The same check that the editor counts its warnings with. */
function warnings(data = example()) {
  return data.forms.flatMap((form, i) => {
    const next = data.forms[i + 1];
    return inspectMove(
      stagePoints(form),
      next && stagePoints(next),
      form.travel,
      stageSettings(data),
      form.controls,
      form.timings,
      data.obstacles,
    ).issues;
  });
}

test("the example has no warnings", () => {
  expect(warnings()).toEqual([]);
});

test("its curved paths prevent a collision", () => {
  const data = example();
  for (const form of data.forms) delete form.controls;
  expect(warnings(data)).toMatchObject([{ kind: "collision", i: 5, j: 4 }]);
});

test.each<[Language, string, string, string]>([
  ["en", "Example: First Light", "Opening", "Chorus"],
  ["de", "Beispiel: Erstes Licht", "Auftakt", "Refrain"],
])("it is complete and labelled in %s", (language, title, form, marker) => {
  setLanguage(language);
  const data = example();
  expect(validateRoutine(structuredClone(data))).toEqual(data);
  expect(data).toMatchObject({ example: true, title });
  expect(data.forms[0].name).toBe(form);
  expect(data.forms.every(({ note }) => note)).toBe(true);
  expect(data.markers!.at(-1)!.name).toBe(marker);
  expect(data.forms.some(({ timings }) => timings)).toBe(true);
  // Everything it marks lies within the routine.
  const end = data.forms.reduce((sum, { duration }) => sum + duration, 0);
  expect(data.markers!.at(-1)!.end).toBe(end);
  expect(Math.max(...data.cues!.map((cue) => cue.end))).toBeLessThan(end);
  expect(Math.max(...data.counts!.map(({ time }) => time))).toBeLessThan(end);
});
