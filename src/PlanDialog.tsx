import { tr } from "./i18n";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { end, fineClock, get, historyStep, set, useEditor } from "./editor";
import { newDraft } from "./MarkerControls";
import type { RehearsalPlan } from "./model";
import { deletePlan, savePlan, togglePlanItem } from "./planActions";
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
  type ItemDraft,
  type PlanDraft,
} from "./plans";
import { Button } from "./shared";
import { SongTimeField } from "./SongTime";
import "./marker-controls.css";
import "./plans.css";

const maxItems = 100;
const brief = (text: string) =>
  text.length > 40 ? text.slice(0, 39).trimEnd() + "…" : text;

export function PlansButton({
  id,
  onOpen,
}: {
  id: string;
  onOpen: (from: HTMLButtonElement) => void;
}) {
  const count = useEditor((s) => s.data.plans?.length ?? 0);
  return (
    <Button
      id={id}
      className="plansOpen"
      title={tr("Rehearsal plans")}
      aria-label={tr("Rehearsal plans") + (count ? `, ${count}` : "")}
      aria-haspopup="dialog"
      symbol="calendar-check"
      onClick={(e) => onOpen(e.currentTarget)}
    >
      <span>{tr("Plans")}</span>
    </Button>
  );
}

export function PlanList({ onOpen }: { onOpen: (id: string) => void }) {
  const plans = useEditor((s) => s.data.plans) ?? [],
    { upcoming, past } = sortPlans(plans);
  if (!plans.length)
    return (
      <p className="hint">
        {tr(
          "Plan a rehearsal by date with notes and a checklist. Give an item song times to jump to that part or loop it from here.",
        )}
      </p>
    );
  return [[tr("Upcoming"), upcoming] as const, [tr("Past"), past] as const].map(
    ([name, plans]) =>
      !!plans.length && (
        <div key={name}>
          <h3 id={"plans" + name}>{name}</h3>
          <ol className="planList" aria-labelledby={"plans" + name}>
            {plans.map(({ id, date, title, items }) => (
              <li key={id}>
                <Button id={"plan-" + id} onClick={() => onOpen(id)}>
                  <span>
                    <b>{title}</b>
                    <em>
                      <time dateTime={date}>{dateLabel(date)}</time> ·{" "}
                      {progressLabel(items)}
                    </em>
                  </span>
                </Button>
              </li>
            ))}
          </ol>
        </div>
      ),
  );
}

/** Creates and downloads a plan's PDF, and says so if that fails. */
function PlanPdf({ plan }: { plan: RehearsalPlan }) {
  const [state, change] = useState({ busy: false, error: "", name: "" }),
    live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function create() {
    if (state.busy) return;
    change({ busy: true, error: "", name: "" });
    try {
      const file = await createPlanPdf(plan);
      // Nobody waits for a file once the plan is closed.
      if (!live.current) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      change({ busy: false, error: "", name: file.name });
    } catch (error) {
      console.error(tr("Plan PDF failed"), error);
      if (live.current)
        change({ busy: false, error: pdfFailure(error), name: "" });
    }
  }
  return (
    <>
      <Button
        id="planPdf"
        symbol="file-text"
        aria-disabled={state.busy}
        aria-busy={state.busy}
        onClick={create}
      >
        {state.busy ? tr("Creating PDF…") : tr("Download PDF")}
      </Button>
      <p
        className={"planPdfStatus" + (state.error ? " danger" : "")}
        role="status"
      >
        {state.error || (state.name && tr("Downloaded {0}", state.name))}
      </p>
    </>
  );
}

export function PlanView({
  plan,
  onEdit,
  onDelete,
  onDone,
}: {
  plan: RehearsalPlan;
  onEdit: () => void;
  onDelete: () => void;
  onDone: () => void;
}) {
  const total = useEditor(end),
    a = useEditor((s) => s.loopA),
    b = useEditor((s) => s.loopB),
    looping = useEditor((s) => s.rangeLoop);
  const { id, date, notes, items } = plan;
  return (
    <>
      <div className="planBody planDetail">
        <p className="planDate">
          <time dateTime={date}>{dateLabel(date)}</time>
          {!!items.length && (
            <span id="planProgress">{progressLabel(items)}</span>
          )}
        </p>
        {!!items.length && (
          <progress
            aria-labelledby="planProgress"
            max={items.length}
            value={items.filter(({ done }) => done).length}
          />
        )}
        {notes.trim() && <p className="planNotes">{notes}</p>}
        {items.length ? (
          <ul className="planChecklist" aria-label={tr("Checklist")}>
            {items.map((item, i) => {
              const range = itemRange(item, total),
                note = range?.note,
                noteId = note ? "planRange" + i : undefined,
                times =
                  range &&
                  `${fineClock(range.start)} – ${fineClock(range.stop)}`,
                active =
                  range && looping && a === range.start && b === range.stop;
              return (
                <li key={i} className={item.done ? "done" : ""}>
                  <label>
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() => togglePlanItem(id, i)}
                    />
                    <span>{item.text}</span>
                  </label>
                  {range && (
                    <div className="planRange">
                      <Button
                        symbol="play"
                        title={range.jump ? tr("Go to this part") : note!}
                        aria-label={tr(
                          "Go to {0} for {1}",
                          times,
                          brief(item.text),
                        )}
                        aria-describedby={noteId}
                        aria-disabled={!range.jump}
                        onClick={() => {
                          if (jumpToItem(item)) onDone();
                        }}
                      >
                        {times}
                      </Button>
                      <Button
                        symbol="repeat-2"
                        className={active ? "active" : ""}
                        title={range.loop ? tr("Loop this part") : note!}
                        aria-label={tr(
                          "Loop {0} for {1}",
                          times,
                          brief(item.text),
                        )}
                        aria-describedby={noteId}
                        aria-disabled={!range.loop}
                        onClick={() => {
                          if (loopItem(item)) onDone();
                        }}
                      >
                        {active ? tr("Looping") : tr("Loop")}
                      </Button>
                    </div>
                  )}
                  {note && (
                    <p id={noteId} className="planOutside warn">
                      {note}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="hint">
            {tr("No checklist yet. Edit the plan to add items.")}
          </p>
        )}
      </div>
      <div className="planActions">
        <Button id="editPlan" symbol="pencil" onClick={onEdit}>
          {tr("Edit")}
        </Button>
        <Button id="deletePlan" symbol="trash-2" onClick={onDelete}>
          {tr("Delete")}
        </Button>
        <PlanPdf key={id} plan={plan} />
      </div>
    </>
  );
}

export function PlanForm({
  draft,
  onChange,
  onSaved,
}: {
  draft: PlanDraft;
  onChange: (draft: PlanDraft) => void;
  onSaved: (id: string) => void;
}) {
  const total = useEditor(end);
  const [tried, attempt] = useState(false),
    [refusal, refuse] = useState("");
  const form = useRef<HTMLFormElement>(null),
    focusNext = useRef("");
  const problem = tried ? findPlanProblem(draft, total) : null,
    { items } = draft;
  useLayoutEffect(() => {
    // The on-screen keyboard would cover half of the form right away.
    if (matchMedia("(pointer: fine)").matches)
      document.getElementById("planTitle")?.focus();
    else form.current?.focus();
  }, []);
  // Rows come, go and move. Focus follows them.
  useLayoutEffect(() => {
    if (focusNext.current) document.getElementById(focusNext.current)?.focus();
    focusNext.current = "";
  });
  const update = (part: Partial<PlanDraft>) => {
    refuse("");
    onChange({ ...draft, ...part });
  };
  const updateItem = (i: number, part: Partial<ItemDraft>) =>
    update({
      items: items.map((item, j) => (j === i ? { ...item, ...part } : item)),
    });
  function addItem(at = items.length) {
    if (items.length >= maxItems) return;
    const item = newItem();
    focusNext.current = "planItem" + item.key;
    update({ items: [...items.slice(0, at), item, ...items.slice(at)] });
  }
  function removeItem(i: number) {
    const next = items[i + 1] ?? items[i - 1];
    focusNext.current = next ? "planItem" + next.key : "addPlanItem";
    update({ items: items.filter((_, j) => j !== i) });
  }
  function moveItem(i: number, by: 1 | -1) {
    if (!items[i + by]) return;
    focusNext.current = `planItem${items[i].key}${by < 0 ? tr("Up") : tr("Down")}`;
    const next = [...items];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    update({ items: next });
  }
  function save() {
    const found = findPlanProblem(draft, total);
    attempt(true);
    if (found) {
      document.getElementById(found.input)?.focus();
      return;
    }
    const known = new Set(get().data.plans?.map((plan) => plan.id));
    const error = savePlan(draftPlan(draft));
    if (error) return refuse(error);
    onSaved(
      draft.id ??
        get().data.plans?.find((plan) => !known.has(plan.id))?.id ??
        "",
    );
  }
  const textOf = (input: string) =>
    problem?.input === input ? problem.text : undefined;
  const wrong = (input: string) =>
    textOf(input) && {
      "aria-invalid": true,
      "aria-describedby": input + "Problem",
    };
  const guidance = (input: string) =>
    textOf(input) && (
      <p className="markerError" id={input + "Problem"} role="alert">
        {textOf(input)}
      </p>
    );
  return (
    <form
      id="planForm"
      ref={form}
      tabIndex={-1}
      aria-labelledby="planHeading"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="planBody">
        <div className="planBasics">
          <div>
            <label htmlFor="planTitle">{tr("Title")}</label>
            <input
              id="planTitle"
              maxLength={100}
              autoComplete="off"
              value={draft.title}
              {...wrong("planTitle")}
              onChange={(e) => update({ title: e.target.value })}
            />
            {guidance("planTitle")}
          </div>
          <div>
            <label htmlFor="planDate">{tr("Date")}</label>
            <input
              id="planDate"
              type="date"
              max="9999-12-31"
              value={draft.date}
              {...wrong("planDate")}
              onChange={(e) => update({ date: e.target.value })}
            />
            {guidance("planDate")}
          </div>
        </div>
        <div>
          <label htmlFor="planNotes">{tr("Notes")}</label>
          <textarea
            id="planNotes"
            rows={3}
            maxLength={3000}
            value={draft.notes}
            {...wrong("planNotes")}
            onChange={(e) => update({ notes: e.target.value })}
          />
          {guidance("planNotes")}
        </div>
        <fieldset className="planItems">
          <legend>{tr("Checklist")}</legend>
          <ol>
            {items.map((item, i) => {
              const input = "planItem" + item.key,
                n = i + 1,
                { times } = item;
              return (
                <li key={item.key}>
                  <input
                    id={input}
                    aria-label={tr("Item {0}", n)}
                    placeholder={tr("What to work on")}
                    maxLength={300}
                    autoComplete="off"
                    value={item.text}
                    {...wrong(input)}
                    onChange={(e) => updateItem(i, { text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || e.nativeEvent.isComposing)
                        return;
                      // Starts the next item instead of saving the plan.
                      e.preventDefault();
                      if (item.text.trim()) addItem(i + 1);
                    }}
                  />
                  {guidance(input)}
                  <div className="planItemTools">
                    <Button
                      symbol="timer"
                      aria-pressed={!!times}
                      aria-label={tr("Song times for item {0}", n)}
                      onClick={() => {
                        if (times) return updateItem(i, { times: undefined });
                        // The marked A–B, or else the current formation.
                        const { start, end } = newDraft("Section");
                        updateItem(i, { times: { start, end } });
                      }}
                    >
                      {tr("Song times")}
                    </Button>
                    <div className="space" />
                    <Button
                      id={input + "Up"}
                      symbol="arrow-up"
                      title={tr("Move up")}
                      aria-label={tr("Move item {0} up", n)}
                      aria-disabled={!i}
                      onClick={() => moveItem(i, -1)}
                    />
                    <Button
                      id={input + "Down"}
                      symbol="arrow-down"
                      title={tr("Move down")}
                      aria-label={tr("Move item {0} down", n)}
                      aria-disabled={n === items.length}
                      onClick={() => moveItem(i, 1)}
                    />
                    <Button
                      symbol="trash-2"
                      title={tr("Remove item")}
                      aria-label={tr("Remove item {0}", n)}
                      onClick={() => removeItem(i)}
                    />
                  </div>
                  {times && (
                    <div className="markerTimes">
                      {(["start", "end"] as const).map((side) => {
                        const label = side === "start" ? "Start" : "End";
                        return (
                          <SongTimeField
                            key={side}
                            id={input + label}
                            label={side === "start" ? "Start" : tr("End")}
                            value={times[side]}
                            problem={textOf(input + label)}
                            onChange={(value) =>
                              updateItem(i, {
                                times: { ...times, [side]: value },
                              })
                            }
                          />
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <Button
            id="addPlanItem"
            symbol="plus"
            disabled={items.length >= maxItems}
            onClick={() => addItem()}
          >
            {tr("Add item")}
          </Button>
          {items.length >= maxItems && (
            <p className="hint">
              {tr("A plan holds up to") + " "}
              {maxItems}
              {" " + tr("items.")}
            </p>
          )}
        </fieldset>
      </div>
      {refusal && (
        <p className="markerError" role="alert">
          {refusal}
        </p>
      )}
      <button id="savePlan" className="primary">
        {draft.id ? tr("Save changes") : tr("Save plan")}
      </button>
    </form>
  );
}

// Jumping closes the dialog. Reopening it returns to the same checklist.
let resume = "";

export function PlanDialog({
  opener,
  onClose,
}: {
  opener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const plans = useEditor((s) => s.data.plans);
  const dialog = useRef<HTMLDialogElement>(null),
    focusNext = useRef("");
  const [chosen, choose] = useState(resume),
    [editing, edit] = useState<{ initial: PlanDraft; draft: PlanDraft } | null>(
      null,
    ),
    [notice, notify] = useState<{ text: string; undo?: boolean } | null>(null);
  const plan = plans?.find(({ id }) => id === chosen);
  useLayoutEffect(() => {
    resume = "";
    set({ playing: false });
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    // If focus falls back to the page, its shortcuts still have to wait.
    function guard(e: KeyboardEvent) {
      if (!dialog.current?.contains(e.target as Node)) e.stopPropagation();
    }
    window.addEventListener("keydown", guard, true);
    return () => window.removeEventListener("keydown", guard, true);
  }, []);
  useLayoutEffect(() => {
    if (!focusNext.current) return;
    (
      document.getElementById(focusNext.current) ??
      document.getElementById("newPlan")
    )?.focus();
    focusNext.current = "";
  });
  /** Shows a plan, or the list without one. */
  function show(id: string, focus: string, news: typeof notice = null) {
    focusNext.current = focus;
    notify(news);
    edit(null);
    choose(id);
  }
  function begin(draft: PlanDraft) {
    notify(null);
    edit({ initial: draft, draft });
  }
  const mayLeave = () =>
    !editing ||
    sameDraft(editing.initial, editing.draft) ||
    confirm(tr("Discard your changes to this plan?"));
  const close = () => {
    if (mayLeave()) dialog.current?.close();
  };
  /** One step back: from the form, then from the plan, then out. */
  function back() {
    if (editing) {
      if (mayLeave()) show(chosen, plan ? "editPlan" : "newPlan");
    } else if (plan) show("", "plan-" + plan.id);
    else close();
  }
  const heading = editing
    ? editing.draft.id
      ? tr("Edit plan")
      : tr("New plan")
    : (plan?.title ?? tr("Rehearsal plans"));
  return (
    <dialog
      id="planDialog"
      ref={dialog}
      aria-labelledby="planHeading"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== "Escape") return;
        // Handled here because a browser may ignore a second refusal to close.
        e.preventDefault();
        back();
      }}
      onCancel={(e) => {
        e.preventDefault();
        back();
      }}
      onClose={() => {
        onClose();
        opener.current?.focus();
      }}
    >
      <div className="heading">
        {(editing || plan) && (
          <Button
            id="planBack"
            title={
              editing && plan ? tr("Back to the plan") : tr("Back to the list")
            }
            aria-label={
              editing && plan ? tr("Back to the plan") : tr("Back to the list")
            }
            symbol="chevron-left"
            onClick={back}
          />
        )}
        <h2 id="planHeading" tabIndex={-1}>
          {heading}
        </h2>
        <Button
          id="closePlans"
          title={tr("Close")}
          aria-label={tr("Close")}
          symbol="x"
          onClick={close}
        />
      </div>
      {editing ? (
        <PlanForm
          draft={editing.draft}
          onChange={(draft) => edit({ ...editing, draft })}
          onSaved={(id) => show(id, "planHeading", { text: tr("Saved.") })}
        />
      ) : plan ? (
        <PlanView
          plan={plan}
          onEdit={() => begin(editPlanDraft(plan))}
          onDelete={() => {
            deletePlan(plan.id);
            show("", "undoPlan", {
              text: tr("Deleted “{0}”.", plan.title),
              undo: true,
            });
          }}
          onDone={() => {
            resume = plan.id;
            close();
          }}
        />
      ) : (
        <>
          <Button
            id="newPlan"
            symbol="plus"
            onClick={() => begin(newPlanDraft())}
          >
            {tr("New plan")}
          </Button>
          <div className="planBody">
            <PlanList onOpen={(id) => show(id, "planHeading")} />
          </div>
        </>
      )}
      <div className="markerNotice">
        <p role="status">{notice?.text}</p>
        {notice?.undo && (
          <Button
            id="undoPlan"
            symbol="undo-2"
            onClick={() => {
              historyStep();
              show("", "newPlan", { text: tr("Restored.") });
            }}
          >
            {tr("Undo")}
          </Button>
        )}
      </div>
    </dialog>
  );
}
