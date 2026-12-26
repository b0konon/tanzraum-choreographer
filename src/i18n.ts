import { de } from "./de";

export type Language = "en" | "de";

export function resolveLanguage(
  saved: string | null,
  browser: string,
): Language {
  if (saved === "de" || saved === "en") return saved;
  return /^de(?:-|$)/i.test(browser) ? "de" : "en";
}

const preference = "tanzraum-language";
function initialLanguage() {
  let saved = null;
  try {
    saved = window.localStorage.getItem(preference);
  } catch {}
  return resolveLanguage(saved, globalThis.navigator?.language ?? "en");
}

export let language = initialLanguage();
const listeners = new Set<() => void>();
export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
/** A number for reading, with a comma in German. */
export const decimal = (value: number, digits = 2) =>
  value.toFixed(digits).replace(".", language === "de" ? "," : ".");
/** The same with only the digits it needs. */
export const number = (value: number) =>
  String(value).replace(".", language === "de" ? "," : ".");
export function setLanguage(next: Language) {
  language = next;
  try {
    window.localStorage.setItem(preference, next);
  } catch {}
  listeners.forEach((listener) => listener());
}
export function updateDocumentLanguage(next: Language) {
  document.documentElement.lang = next;
  document.title =
    next === "de"
      ? "Tanzraum • Choreografiestudio"
      : "Tanzraum • Choreography studio";
}

export function tr(key: keyof typeof de, ...values: unknown[]): string {
  const pattern = language === "de" ? de[key] : key;
  return pattern.replace(/\{(\d+)\}/g, (_, index) => {
    const value = values[index];
    return typeof value === "number" ? number(value) : String(value);
  });
}

const nouns = {
  dancer: ["Tänzer", "Tänzer"],
  "locked dancer": ["gesperrter Tänzer", "gesperrte Tänzer"],
  "unlocked dancer": ["beweglicher Tänzer", "bewegliche Tänzer"],
  formation: ["Formation", "Formationen"],
  position: ["Position", "Positionen"],
  tap: ["Tipp", "Tipps"],
  count: ["Zählzeit", "Zählzeiten"],
  "cue sheet": ["Tanzblatt", "Tanzblätter"],
  "step cue": ["Schrittanweisung", "Schrittanweisungen"],
  gap: ["Lücke", "Lücken"],
  warning: ["Warnung", "Warnungen"],
  substitute: ["Ersatzperson", "Ersatzpersonen"],
  spot: ["Platz", "Plätze"],
};
export function quantity(n: number, noun: keyof typeof nouns) {
  const word =
    language === "de"
      ? nouns[noun][n === 1 ? 0 : 1]
      : noun + (n === 1 ? "" : "s");
  return n + " " + word;
}
