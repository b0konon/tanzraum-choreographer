import { language, tr } from "./i18n";

/** Filled in by vite.config.ts from the commit that was built. */
declare const __BUILD__: { id: string; date: string | null };
export const build = __BUILD__;

/** Short enough to read out over the phone. */
export function buildLabel({ id, date } = build) {
  if (!date) return tr("App version {0}", id);
  // Noon keeps the calendar day the same wherever it is shown.
  const day = new Date(date + "T12:00:00").toLocaleDateString(language, {
    dateStyle: "medium",
  });
  return tr("App version {0} · {1}", id, day);
}
