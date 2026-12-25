import { afterEach, expect, test, vi } from "vitest";
import { de } from "../src/de";
import {
  language,
  quantity,
  resolveLanguage,
  setLanguage,
  subscribeLanguage,
  tr,
} from "../src/i18n";
import { sample } from "../src/model";
import { cueLabel } from "../src/cues";
import { routineRevision } from "../src/routineRevision";
import { stageFields } from "../src/stages";

afterEach(() => {
  vi.unstubAllGlobals();
  setLanguage("en");
});

test("German browser variants, explicit preferences and fallback", () => {
  expect(resolveLanguage(null, "de-AT")).toBe("de");
  expect(resolveLanguage("en", "de-DE")).toBe("en");
  expect(resolveLanguage("de", "fr")).toBe("de");
  expect(resolveLanguage("invalid", "fr")).toBe("en");
});

test("switches immediately, stores the choice and preserves the routine", () => {
  const setItem = vi.fn();
  vi.stubGlobal("window", { localStorage: { setItem } });
  const data = sample();
  const before = routineRevision(data);
  const listener = vi.fn();
  const unsubscribe = subscribeLanguage(listener);
  setLanguage("de");
  unsubscribe();
  expect(setItem).toHaveBeenCalledWith("tanzraum-language", "de");
  expect(listener).toHaveBeenCalledOnce();
  expect(language).toBe("de");
  expect(stageFields()[0][1]).toBe("Bühnenbreite (m)");
  expect(tr("Go to {0}", "Play {0} $&")).toBe("Zu Play {0} $& springen");
  expect(quantity(1, "formation")).toBe("1 Formation");
  expect(quantity(2, "formation")).toBe("2 Formationen");
  expect(
    cueLabel(data, { id: "a", target: "all", start: 0, end: 1, text: "Play" }),
  ).toBe("Alle");
  expect(routineRevision(data)).toBe(before);
  setLanguage("en");
  expect(stageFields()[0][1]).toBe("Stage width (m)");
  expect(listener).toHaveBeenCalledOnce();
});

test("language selection still works with blocked storage", () => {
  vi.stubGlobal("window", {
    get localStorage() {
      throw new Error("blocked");
    },
  });
  setLanguage("de");
  expect(tr("New project")).toBe("Neues Projekt");
});

test("German translations never refer to a missing interpolation value", () => {
  for (const [key, translation] of Object.entries(de)) {
    expect(translation.trim(), key).not.toBe("");
    for (const token of translation.match(/\{\d+\}/g) ?? [])
      expect(key).toContain(token);
  }
});
