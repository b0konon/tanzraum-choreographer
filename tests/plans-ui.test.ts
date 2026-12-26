import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import { end, get, set, useEditor } from "../src/editor";
import { sample, type PlanItem, type RehearsalPlan } from "../src/model";
import { PlanForm, PlanList, PlansButton, PlanView } from "../src/PlanDialog";
import {
  createPlanPdf,
  dateLabel,
  draftPlan,
  editPlanDraft,
  findPlanProblem,
  itemRange,
  jumpToItem,
  loopItem,
  newItem,
  newPlanDraft,
  pdfFailure,
  progressLabel,
  sameDraft,
  sortPlans,
  today,
  type ItemDraft,
} from "../src/plans";
import { runPlayback, togglePlay } from "../src/rehearsal";

const mocks = vi.hoisted(() => ({ planPdf: vi.fn() }));
vi.mock("../src/planPdf", () => mocks);

const plan = (part: Partial<RehearsalPlan> = {}): RehearsalPlan => ({
  id: "a",
  date: "2027-01-09",
  title: "Run-through",
  notes: "",
  items: [],
  ...part,
});
const item = (part: Partial<PlanItem> = {}): PlanItem => ({
  text: "Circle",
  done: false,
  ...part,
});
const at = (value: number) => ({ text: String(value), value });
const nothing = () => {};
/** Server rendering reads the store's initial state. */
function state(plans?: RehearsalPlan[], part = {}) {
  const next = { data: { ...sample(), plans }, ...part };
  Object.assign(useEditor.getInitialState(), next);
  set(next);
}
const view = (shown: RehearsalPlan) =>
  renderToStaticMarkup(
    createElement(PlanView, {
      plan: shown,
      onEdit: nothing,
      onDelete: nothing,
      onDone: nothing,
    }),
  );
const buttons = (html: string) =>
  html.match(/<button[^>]*aria-label="(Go to|Loop)[^>]*>/g) ?? [];

beforeEach(() => {
  mocks.planPdf.mockReset();
  state(undefined, {
    time: 0,
    index: 0,
    duration: 0,
    playing: false,
    loop: false,
    rangeLoop: false,
    loopA: null,
    loopB: null,
  });
});

test("today follows the local calendar", () => {
  expect(today(new Date(2027, 0, 9, 0, 5))).toBe("2027-01-09");
  expect(today(new Date(2027, 11, 31, 23, 59))).toBe("2027-12-31");
  expect(dateLabel("2027-01-09", "2027-01-09")).toMatch(/^Today, .*9/);
  // The year only shows if it differs, and the day never shifts.
  expect(dateLabel("2027-01-09", "2027-02-01")).not.toContain("2027");
  expect(dateLabel("2028-02-29", "2027-02-01")).toMatch(/29.*2028|2028.*29/);
});

test("the next rehearsal comes first and the last one leads the past", () => {
  const dates = ["2027-03-01", "2026-12-01", "2027-01-09", "2027-01-02"];
  const plans = dates.map((date) => plan({ id: date, date }));
  const { upcoming, past } = sortPlans(plans, "2027-01-09");
  expect(upcoming.map(({ id }) => id)).toEqual(["2027-01-09", "2027-03-01"]);
  expect(past.map(({ id }) => id)).toEqual(["2027-01-02", "2026-12-01"]);
  expect(plans.map(({ id }) => id)).toEqual(dates);
});

test("progress counts what is done", () => {
  expect(progressLabel([])).toBe("No checklist");
  expect(progressLabel([item({ done: true }), item()])).toBe("1 of 2 done");
  expect(progressLabel([item({ done: true })])).toBe("All 1 done");
});

test("jumping and looping use the playback state the transport plays", () => {
  const part = item({ start: 10, end: 12.5 });
  set({ playing: true, loop: true, loopA: 1, loopB: 2, rangeLoop: true });
  expect(jumpToItem(part)).toBe(true);
  expect(get()).toMatchObject({
    time: 10,
    index: 1,
    playing: false,
    loop: false,
    rangeLoop: false,
  });
  set({ loop: true });
  expect(loopItem(part)).toBe(true);
  expect(get()).toMatchObject({
    time: 10,
    loop: false,
    rangeLoop: true,
    loopA: 10,
    loopB: 12.5,
  });
  // Playing past the end of the part wraps around to its start.
  let frame: (now: number) => void = nothing;
  vi.stubGlobal("requestAnimationFrame", (next: typeof frame) => {
    frame = next;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", nothing);
  try {
    togglePlay();
    const stop = runPlayback({
      src: "",
      pause: nothing,
    } as unknown as HTMLAudioElement);
    frame(performance.now() + 3000);
    expect(get().time).toBeGreaterThanOrEqual(10);
    expect(get().time).toBeLessThan(12.5);
    stop();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("times beyond the timeline neither jump nor loop", () => {
  const total = end();
  expect(total).toBe(48);
  expect(itemRange(item(), total)).toBeNull();
  expect(itemRange(item({ start: 40, end: 48 }), total)).toMatchObject({
    jump: true,
    loop: true,
    note: null,
  });
  const cut = item({ start: 47, end: 50 }),
    lost = item({ start: 60, end: 62 });
  set({ time: 5, loopA: 1, loopB: 2 });
  for (const wrong of [item(), cut, lost]) expect(loopItem(wrong)).toBe(false);
  for (const wrong of [item(), lost]) expect(jumpToItem(wrong)).toBe(false);
  expect(get()).toMatchObject({ time: 5, loopA: 1, loopB: 2, rangeLoop: false });
  expect(jumpToItem(cut)).toBe(true);
  expect(get().time).toBe(47);
});

test("a plan shows its checklist, times and what can't be played", () => {
  const html = view(
    plan({
      notes: "Bring shoes.\nBe early.",
      items: [
        item({ text: "Warm up", done: true }),
        item({ start: 10, end: 12 }),
        item({ text: "Outro", start: 47, end: 50 }),
        item({ text: "Encore", start: 60, end: 62 }),
      ],
    }),
  );
  const rows = html.match(/<li.*?<\/li>/gs)!;
  expect(rows).toHaveLength(4);
  expect(html).toContain("Bring shoes.\nBe early.");
  expect(html).toContain("1 of 4 done");
  expect(rows[0]).toContain('checked=""');
  expect(buttons(rows[0])).toHaveLength(0);
  expect(rows[1]).toContain('aria-label="Go to 00:10.0 – 00:12.0 for Circle"');
  expect(rows[1]).toContain('aria-label="Loop 00:10.0 – 00:12.0 for Circle"');
  expect(rows[1]).not.toContain('aria-disabled="true"');
  const [jump, loop] = buttons(rows[2]);
  expect(jump).toContain('aria-disabled="false"');
  expect(loop).toContain('aria-disabled="true"');
  expect(rows[2]).toContain("Ends after the timeline.");
  for (const button of buttons(rows[3])) {
    expect(button).toContain('aria-disabled="true"');
    expect(button).toContain('aria-describedby="planRange3"');
  }
  expect(rows[3]).toContain('<p id="planRange3" class="planOutside warn">After');
  expect(html).toContain("Download PDF");
});

test("the list groups plans by date and the button counts them", () => {
  const list = () => renderToStaticMarkup(createElement(PlanList, { onOpen: nothing }));
  expect(list()).toContain("Plan a rehearsal by date");
  state([
    plan({ id: "old", date: "2001-01-01", title: "First" }),
    plan({ id: "new", date: "2901-01-01", title: "Last", items: [item()] }),
  ]);
  const html = list();
  expect(html.indexOf("Upcoming")).toBeLessThan(html.indexOf("Past"));
  expect(html.indexOf("Last")).toBeLessThan(html.indexOf("First"));
  expect(html).toContain("0 of 1 done");
  const button = renderToStaticMarkup(
    createElement(PlansButton, { id: "plans", onOpen: nothing }),
  );
  expect(button).toContain('aria-label="Rehearsal plans, 2"');
});

test("editing keeps progress and exact times, and drops empty rows", () => {
  const saved = plan({
    items: [item({ done: true, start: 1.23456, end: 9.87654 }), item()],
  });
  const draft = editPlanDraft(saved);
  expect(draftPlan(draft)).toEqual(saved);
  const longer = { ...draft, items: [...draft.items, newItem()] };
  expect(draftPlan(longer)).toEqual(saved);
  expect(sameDraft(draft, longer)).toBe(true);
  expect(sameDraft(draft, { ...draft, notes: "New" })).toBe(false);
  const untimed = draftPlan({
    ...draft,
    items: [{ ...draft.items[0], times: undefined }],
  });
  expect(untimed.items).toEqual([{ text: "Circle", done: true }]);
  expect(newPlanDraft().date).toBe(today());
});

test("problems name the input and the way out", () => {
  const row = (part: Partial<ItemDraft>): ItemDraft => ({
    key: 7,
    text: "Circle",
    done: false,
    ...part,
  });
  const problem = (part: object) =>
    findPlanProblem({ ...editPlanDraft(plan()), ...part }, 48);
  const timed = (start: number, end: number, saved?: ItemDraft["saved"]) =>
    problem({ items: [row({ times: { start: at(start), end: at(end) }, saved })] });
  expect(problem({})).toBeNull();
  expect(problem({ date: "" })?.input).toBe("planDate");
  expect(problem({ title: "  " })?.input).toBe("planTitle");
  expect(problem({ title: "x".repeat(101) })?.text).toContain("100");
  expect(problem({ notes: "x".repeat(3001) })?.input).toBe("planNotes");
  expect(problem({ items: [row({ text: " " })] })).toBeNull();
  expect(problem({ items: [row({ text: "x".repeat(301) })] })?.input).toBe(
    "planItem7",
  );
  // Times without a description would be lost.
  expect(
    problem({ items: [row({ text: "", times: { start: at(1), end: at(2) } })] })
      ?.input,
  ).toBe("planItem7");
  expect(timed(1, 1.1)).toBeNull();
  expect(timed(1, 1.05)?.input).toBe("planItem7End");
  expect(timed(NaN, 2)?.input).toBe("planItem7Start");
  expect(timed(1, 60)?.text).toBe("The timeline ends at 00:48.0.");
  // Beyond a shortened routine, an item keeps its times until they change.
  expect(timed(60, 62, { start: 60, end: 62 })).toBeNull();
  expect(timed(60, 63, { start: 60, end: 62 })?.input).toBe("planItem7End");
});

test("the form labels each row's controls", () => {
  const draft = editPlanDraft(
    plan({ items: [item({ start: 1, end: 2 }), item({ text: "Bow" })] }),
  );
  const html = renderToStaticMarkup(
    createElement(PlanForm, {
      draft,
      onChange: nothing,
      onSaved: nothing,
      onCancel: nothing,
    }),
  );
  expect(html).toContain('type="date"');
  for (const label of ["Item 1", "Item 2", "Move item 2 up", "Remove item 2"])
    expect(html).toContain(`aria-label="${label}"`);
  expect(html.match(/class="stepper"/g)).toHaveLength(2);
  expect(html).toContain("Save changes");
});

test("the PDF gets the routine and plan, and failures read well", async () => {
  const saved = plan(),
    file = new File([], "plan.pdf");
  mocks.planPdf.mockResolvedValueOnce(file);
  expect(await createPlanPdf(saved)).toBe(file);
  expect(mocks.planPdf).toHaveBeenCalledWith(get().data, saved);
  mocks.planPdf.mockRejectedValueOnce(Error("Too long."));
  await expect(createPlanPdf(saved)).rejects.toThrow("Too long.");
  expect(pdfFailure(Error("Too long."))).toBe("Too long.");
  // Such as a chunk that can't load.
  expect(pdfFailure(TypeError("error loading module"))).toBe(
    "Could not create the PDF. Try again.",
  );
});
