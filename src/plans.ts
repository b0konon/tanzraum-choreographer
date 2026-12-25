import { holdUpdates, outdatedFailure, useUpdates } from "./updates";
import { language, tr } from "./i18n";
import { end, get, seek, set } from "./editor";
import type { PlanItem, RehearsalPlan } from "./model";
import { entry, showTime, timeProblem, type TimeEntry } from "./SongTime";

/** Today's date where the choreographer is, not in UTC. */
export function today(now = new Date()) {
  const pad = (n: number, length = 2) => String(n).padStart(length, "0");
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function dateLabel(date: string, now = today()) {
  const label = new Date(date + "T00:00").toLocaleDateString(language, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(date.slice(0, 4) !== now.slice(0, 4) && { year: "numeric" }),
  });
  return date === now ? tr("Today, {0}", label) : label;
}

/** The next rehearsal comes first, and then the most recent past one. */
export function sortPlans(plans: RehearsalPlan[], now = today()) {
  const byDate = (a: RehearsalPlan, b: RehearsalPlan) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  return {
    upcoming: plans.filter(({ date }) => date >= now).sort(byDate),
    past: plans.filter(({ date }) => date < now).sort((a, b) => byDate(b, a)),
  };
}

export function progressLabel(items: PlanItem[]) {
  if (!items.length) return tr("No checklist");
  const done = items.filter((item) => item.done).length;
  return done === items.length
    ? tr("All {0} done", done)
    : tr("{0} of {1} done", done, items.length);
}

/** What can be played of an item, and why not if something can't. */
export function itemRange({ start, end: stop }: PlanItem, total: number) {
  if (start === undefined || stop === undefined) return null;
  const jump = start <= total,
    loop = stop <= total;
  return {
    start,
    stop,
    jump,
    loop,
    note: !jump
      ? tr("After the end of the timeline. Edit its times to play it.")
      : !loop
        ? tr("Ends after the timeline. Edit its end to loop it.")
        : null,
  };
}

/** Moves the playhead to an item. Returns whether it is on the timeline. */
export function jumpToItem(item: PlanItem) {
  const range = itemRange(item, end());
  if (!range?.jump) return false;
  set({ playing: false, loop: false, rangeLoop: false });
  seek(range.start);
  return true;
}

/** Sets A–B to an item's times. Returns whether all of it can play. */
export function loopItem(item: PlanItem) {
  const range = itemRange(item, end());
  if (!range?.loop) return false;
  set({
    playing: false,
    loop: false,
    rangeLoop: true,
    loopA: range.start,
    loopB: range.stop,
  });
  seek(range.start);
  return true;
}

export type ItemDraft = {
  key: number; // Keeps rows apart while they move.
  text: string;
  done: boolean;
  times?: { start: TimeEntry; end: TimeEntry };
  saved?: { start: number; end: number };
};
export type PlanDraft = {
  id?: string;
  date: string;
  title: string;
  notes: string;
  items: ItemDraft[];
};

let keys = 0;
export const newItem = (): ItemDraft => ({
  key: ++keys,
  text: "",
  done: false,
});

export const newPlanDraft = (): PlanDraft => ({
  date: today(),
  title: "",
  notes: "",
  items: [newItem()],
});

export const editPlanDraft = (plan: RehearsalPlan): PlanDraft => ({
  ...plan,
  items: plan.items.map(({ text, done, start, end }) => ({
    key: ++keys,
    text,
    done,
    ...(start !== undefined &&
      end !== undefined && {
        times: { start: entry(start), end: entry(end) },
        saved: { start, end },
      }),
  })),
});

/** A row that was added but never filled in. It isn't saved. */
const blank = ({ text, times }: ItemDraft) => !text.trim() && !times;

export const sameDraft = (a: PlanDraft, b: PlanDraft) =>
  JSON.stringify({ ...a, items: a.items.filter((item) => !blank(item)) }) ===
  JSON.stringify({ ...b, items: b.items.filter((item) => !blank(item)) });

/** Says which input to fix and how. Core has the final say on saving. */
export function findPlanProblem(
  { date, title, notes, items }: PlanDraft,
  total: number,
): { input: string; text: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000"))
    return { input: "planDate", text: tr("Choose a date.") };
  if (!title.trim()) return { input: "planTitle", text: tr("Enter a title.") };
  if (title.trim().length > 100)
    return { input: "planTitle", text: tr("Use up to 100 characters.") };
  if (notes.length > 3000)
    return { input: "planNotes", text: tr("Use up to 3000 characters.") };
  for (const item of items) {
    if (blank(item)) continue;
    const input = "planItem" + item.key,
      text = item.text.trim();
    if (!text) return { input, text: tr("Say what to work on.") };
    if (text.length > 300)
      return { input, text: tr("Use up to 300 characters.") };
    if (!item.times) continue;
    const { start, end } = item.times;
    for (const [side, { value }, saved] of [
      ["Start", start, item.saved?.start],
      ["End", end, item.saved?.end],
    ] as const) {
      const text = timeProblem(value, total, saved);
      if (text) return { input: input + side, text };
    }
    if (end.value - start.value < 0.1 - 1e-9)
      return {
        input: input + "End",
        text: tr(
          "The end has to be at least 0.1 s after the start at {0}.",
          showTime(start.value),
        ),
      };
  }
  return null;
}

/** The plan as core saves it. */
export const draftPlan = ({ items, ...plan }: PlanDraft) => ({
  ...plan,
  title: plan.title.trim(),
  items: items
    .filter((item) => !blank(item))
    .map(({ text, done, times }): PlanItem => ({
      text: text.trim(),
      done,
      ...(times && { start: times.start.value, end: times.end.value }),
    })),
});

/** Creates the PDF of the current routine's plan. Its code loads on first use. */
export async function createPlanPdf(plan: RehearsalPlan) {
  const { data } = get(),
    release = holdUpdates();
  try {
    const { planPdf } = await import("./planPdf");
    return await planPdf(data, plan);
  } finally {
    release();
  }
}

export function pdfFailure(error: unknown) {
  if (useUpdates.getState().outdated) return outdatedFailure();
  // Browser errors have their own names and technical messages.
  return error instanceof Error && error.name === "Error" && error.message
    ? error.message
    : tr("Could not create the PDF. Try again.");
}
