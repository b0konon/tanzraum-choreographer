import { tr } from "./i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { deleteCue, saveCue } from "./cueActions";
import { cueLabel } from "./cues";
import {
  end,
  fineClock,
  get,
  historyStep,
  seek,
  set,
  start as formationStart,
  useEditor,
} from "./editor";
import type { Routine, StepCue } from "./model";
import { Button } from "./shared";
import {
  entry,
  showTime,
  SongTimeField,
  timeProblem,
  type TimeEntry,
} from "./SongTime";
import "./marker-controls.css";
import "./cue-controls.css";

// On phones the sections list opens the cues, so the state sits outside.
const useCueDialog = create(() => ({ open: false }));
export function showCues(open: boolean) {
  if (open) set({ playing: false });
  useCueDialog.setState({ open });
}

export type CueDraft = {
  id?: string;
  text: string;
  start: TimeEntry;
  end: TimeEntry;
  target: string; // The value of the chosen option.
};
/** Whether saving either draft gives the same cue. */
export const sameDraft = (a: CueDraft, b: CueDraft) =>
  a.text.trim() === b.text.trim() &&
  a.target === b.target &&
  a.start.value === b.start.value &&
  a.end.value === b.end.value;
type Field = "text" | "target" | "start" | "end";
type Problem = { field: Field; text: string };

export function targetValue(target: StepCue["target"]) {
  if (target === "all") return target;
  return "dancer" in target
    ? "dancer:" + target.dancer
    : "group:" + target.group;
}

/** The target behind an option, or null if it is no longer there. */
export function readTarget(
  value: string,
  { dancers, groups }: Pick<Routine, "dancers" | "groups">,
): StepCue["target"] | null {
  if (value === "all") return value;
  const group = groups?.find(({ id }) => value === "group:" + id);
  if (group) return { group: group.id };
  const dancer = dancers.findIndex((_, i) => value === "dancer:" + i);
  return dancer < 0 ? null : { dancer };
}

/** Says which field to fix and how. Core has the final say on saving. */
export function findCueProblem(
  draft: CueDraft,
  data: Routine,
  total: number,
  previous?: StepCue,
): Problem | null {
  const text = draft.text.trim();
  if (!text) return { field: "text", text: tr("Enter an instruction.") };
  if (text.length > 300)
    return { field: "text", text: tr("Use up to 300 characters.") };
  if (!readTarget(draft.target, data))
    return { field: "target", text: tr("Choose who this cue is for.") };
  for (const field of ["start", "end"] as const) {
    const text = timeProblem(draft[field].value, total, previous?.[field]);
    if (text) return { field, text };
  }
  if (draft.end.value - draft.start.value < 0.1 - 1e-9)
    return {
      field: "end",
      text: tr(
        "The end has to be at least 0.1 s after the start at {0}.",
        showTime(draft.start.value),
      ),
    };
  return null;
}

/** Two seconds from the playhead, or the last ones at the very end. */
export function newCueDraft(): CueDraft {
  const total = end(),
    { time } = get(),
    from = total - time >= 0.1 ? time : Math.max(0, total - 2);
  return {
    text: "",
    target: "all",
    start: entry(from),
    end: entry(Math.min(from + 2, total)),
  };
}

const editDraft = (cue: StepCue): CueDraft => ({
  id: cue.id,
  text: cue.text,
  target: targetValue(cue.target),
  start: entry(cue.start),
  end: entry(cue.end),
});

export function CueList({
  onEdit,
  onNew,
  onDelete,
  onDone,
}: {
  onEdit: (cue: StepCue) => void;
  onNew: () => void;
  onDelete: (cue: StepCue) => void;
  onDone: () => void;
}) {
  const data = useEditor((s) => s.data),
    time = useEditor((s) => s.time),
    total = useEditor(end);
  return (
    <>
      <div className="markerAdd">
        <Button id="addCue" symbol="plus" onClick={onNew}>
          <span>
            <b>{tr("Add cue")}</b>
            <em>
              {tr("At playhead,") + " "}
              {fineClock(time)}
            </em>
          </span>
        </Button>
      </div>
      {data.cues?.length ? (
        <ol className="markerList cueList" aria-label={tr("Step cues by time")}>
          {data.cues.map((cue) => {
            const { id, text, start, end: stop } = cue;
            const lost = start > total,
              note = lost
                ? tr("After the end of the timeline. Edit its times to use it.")
                : stop > total
                  ? tr("Ends after the timeline.")
                  : null,
              // Tells apart cues with the same text, and keeps long ones short.
              label = `${text.length > 40 ? text.slice(0, 39).trimEnd() + "…" : text}, ${fineClock(start)}`;
            return (
              <li key={id}>
                <Button
                  id={"cue-" + id}
                  className="markerJump"
                  title={lost ? note! : tr("Go to {0}", fineClock(start))}
                  aria-disabled={lost}
                  onClick={() => {
                    if (lost) return;
                    set({ playing: false, loop: false, rangeLoop: false });
                    seek(start);
                    onDone();
                  }}
                >
                  <span>
                    <b>{text}</b>
                    <em>
                      {fineClock(start)} – {fineClock(stop)} ·{" "}
                      {cueLabel(data, cue)}
                    </em>
                    {note && <em className="warn">{note}</em>}
                  </span>
                </Button>
                <Button
                  id={"edit-cue-" + id}
                  title={tr("Edit cue")}
                  aria-label={tr("Edit {0}", label)}
                  symbol="pencil"
                  onClick={() => onEdit(cue)}
                />
                <Button
                  title={tr("Delete cue")}
                  aria-label={tr("Delete {0}", label)}
                  symbol="trash-2"
                  onClick={() => onDelete(cue)}
                />
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="hint">
          {tr(
            "Cues are short instructions for a stretch of the song, such as “Arms up” from 0:12 to 0:14. Each one is for everyone, a group or a single dancer.",
          )}
        </p>
      )}
    </>
  );
}

/** The counts within the timeline, listed under the formation they fall in. */
export function countGroups(data: Routine, total: number) {
  const counts = data.counts?.filter(({ time }) => time <= total) ?? [];
  return data.forms
    .map(({ name }, i) => {
      const from = formationStart(i, data) - 1e-8,
        // Music may run on after the last formation.
        to =
          i < data.forms.length - 1
            ? formationStart(i + 1, data) - 1e-8
            : Infinity;
      return {
        name,
        counts: counts.filter(({ time }) => time >= from && time < to),
      };
    })
    .filter(({ counts }) => counts.length);
}

/**
 * Copies the time of a marked count into a field. The cue only keeps the
 * seconds, so it stays put if the count changes later.
 */
export function CountPicker({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: TimeEntry) => void;
}) {
  const data = useEditor((s) => s.data),
    total = useEditor(end),
    groups = countGroups(data, total),
    all = groups.flatMap(({ counts }) => counts);
  if (!all.length) return null;
  return (
    <select
      id={id}
      className="cueCount"
      aria-label={tr("Set {0} to a marked count", label)}
      value={all.find(({ time }) => time === value)?.id ?? ""}
      onChange={({ target }) => {
        const count = all.find((c) => c.id === target.value);
        if (count) onChange(entry(count.time));
      }}
    >
      <option value="" disabled>
        {tr("Use a count…")}
      </option>
      {groups.map(({ name, counts }, i) => (
        <optgroup key={i} label={name}>
          {counts.map(({ id, time, count, note }) => (
            <option key={id} value={id}>
              {`${count} · ${showTime(time)}${note ? ` · ${note}` : ""}`}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

const inputs = {
  text: "cueText",
  target: "cueTarget",
  start: "cueStart",
  end: "cueEnd",
};

export function CueForm({
  draft,
  onChange,
  onSaved,
}: {
  draft: CueDraft;
  onChange: (draft: CueDraft) => void;
  onSaved: (id: string) => void;
}) {
  const data = useEditor((s) => s.data),
    total = useEditor(end);
  const [tried, attempt] = useState(false),
    [refusal, refuse] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const previous = data.cues?.find((cue) => cue.id === draft.id),
    problem = tried ? findCueProblem(draft, data, total, previous) : null,
    length = draft.end.value - draft.start.value;
  const update = (part: Partial<CueDraft>) => {
    refuse("");
    onChange({ ...draft, ...part });
  };
  useLayoutEffect(() => {
    // The on-screen keyboard would cover half of the form right away.
    if (matchMedia("(pointer: fine)").matches)
      document.getElementById(inputs.text)?.focus();
    else form.current?.focus();
  }, []);
  function save() {
    const found = findCueProblem(draft, data, total, previous),
      target = readTarget(draft.target, data);
    attempt(true);
    if (found || !target) {
      document.getElementById(inputs[found?.field ?? "target"])?.focus();
      return;
    }
    const known = new Set(data.cues?.map((cue) => cue.id));
    const error = saveCue({
      id: draft.id,
      text: draft.text.trim(),
      start: draft.start.value,
      end: draft.end.value,
      target,
    });
    if (error) return refuse(error);
    onSaved(
      draft.id ?? get().data.cues?.find((cue) => !known.has(cue.id))?.id ?? "",
    );
  }
  const textOf = (field: Field) =>
    problem?.field === field ? problem.text : undefined;
  const wrong = (field: Field) =>
    textOf(field) && {
      "aria-invalid": true,
      "aria-describedby": inputs[field] + "Problem",
    };
  const guidance = (field: Field) =>
    textOf(field) && (
      <p className="markerError" id={inputs[field] + "Problem"} role="alert">
        {textOf(field)}
      </p>
    );
  const timeField = (key: "start" | "end", label: string) => (
    <div>
      <SongTimeField
        id={inputs[key]}
        label={label}
        value={draft[key]}
        problem={textOf(key)}
        onChange={(value) => update({ [key]: value })}
      />
      <CountPicker
        id={inputs[key] + "Count"}
        label={label}
        value={draft[key].value}
        onChange={(value) => update({ [key]: value })}
      />
    </div>
  );
  return (
    <form
      id="cueForm"
      ref={form}
      tabIndex={-1}
      aria-labelledby="cueHeading"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div>
        <label htmlFor="cueText">{tr("Instruction")}</label>
        <textarea
          id="cueText"
          rows={2}
          maxLength={300}
          value={draft.text}
          {...wrong("text")}
          onChange={(e) => update({ text: e.target.value })}
        />
        {guidance("text")}
      </div>
      <div>
        <label htmlFor="cueTarget">{tr("For")}</label>
        <select
          id="cueTarget"
          value={draft.target}
          {...wrong("target")}
          onChange={(e) => update({ target: e.target.value })}
        >
          <option value="all">{tr("Everyone")}</option>
          {!!data.groups?.length && (
            <optgroup label={tr("Groups")}>
              {data.groups.map(({ id, name }) => (
                <option key={id} value={"group:" + id}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label={tr("Dancers")}>
            {data.dancers.map(({ name }, i) => (
              <option key={i} value={"dancer:" + i}>
                {name}
              </option>
            ))}
          </optgroup>
        </select>
        {guidance("target")}
      </div>
      <div className="markerTimes">
        {timeField("start", "Start")}
        {timeField("end", tr("End"))}
      </div>
      <p className="hint">
        {length >= 0.1 - 1e-9
          ? tr("Shows for {0} s.", Number(length.toFixed(2))) + " "
          : ""}
        {tr("Type minutes and seconds like 1:23.4, or just seconds.")}
        {!!data.counts?.length &&
          " " +
            tr(
              "Choosing a count copies its time. The cue stays there if the count moves.",
            )}
      </p>
      {refusal && (
        <p className="markerError" role="alert">
          {refusal}
        </p>
      )}
      <div className="markerActions">
        <button id="saveCue" className="primary">
          {draft.id ? tr("Save changes") : tr("Add cue")}
        </button>
      </div>
    </form>
  );
}

function CueDialog() {
  const dialog = useRef<HTMLDialogElement>(null),
    focusNext = useRef(""),
    leaving = useRef(false);
  const [editing, edit] = useState<{
      initial: CueDraft;
      draft: CueDraft;
    } | null>(null),
    [notice, notify] = useState<{ text: string; undo?: boolean } | null>(null);
  useLayoutEffect(() => {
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
    if (editing || !focusNext.current) return;
    (
      document.getElementById(focusNext.current) ??
      document.getElementById("addCue")
    )?.focus();
    focusNext.current = "";
  });
  function begin(draft: CueDraft) {
    notify(null);
    edit({ initial: draft, draft });
  }
  function back(focus: string, news: typeof notice = null) {
    focusNext.current = focus;
    notify(news);
    edit(null);
  }
  const draft = editing?.draft;
  const mayLeave = () =>
    !editing ||
    sameDraft(editing.initial, editing.draft) ||
    confirm(tr("Discard your changes to this cue?"));
  const cancel = () => {
    if (mayLeave()) back(draft?.id ? "edit-cue-" + draft.id : "addCue");
  };
  const close = () => {
    if (!mayLeave()) return;
    leaving.current = true;
    dialog.current?.close();
  };
  return (
    <dialog
      id="cueDialog"
      aria-labelledby="cueHeading"
      ref={dialog}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== "Escape" || !editing) return;
        // Handled here because a browser may ignore a second refusal to close.
        e.preventDefault();
        cancel();
      }}
      onCancel={(e) => {
        if (!editing) return;
        e.preventDefault();
        cancel();
      }}
      onClose={() => {
        // The back gesture on a phone can close it without asking at all.
        if (!leaving.current && !mayLeave()) {
          dialog.current?.showModal();
          return;
        }
        showCues(false);
        // Phones hide the button. There, the list of sections led here.
        const opener = document.getElementById("cues");
        (opener?.offsetParent
          ? opener
          : document.getElementById("markers")
        )?.focus();
      }}
    >
      <div className="heading">
        {draft && (
          <Button
            id="cueBack"
            title={tr("Back to the list")}
            aria-label={tr("Back to the list")}
            symbol="chevron-left"
            onClick={cancel}
          />
        )}
        <span id="cueHeading">
          {!draft ? tr("Step cues") : draft.id ? tr("Edit cue") : tr("New cue")}
        </span>
        <div className="space" />
        <Button
          id="closeCues"
          title={tr("Close")}
          aria-label={tr("Close")}
          symbol="x"
          onClick={close}
        />
      </div>
      {editing ? (
        <CueForm
          draft={editing.draft}
          onChange={(draft) => edit({ ...editing, draft })}
          onSaved={(id) => back("cue-" + id, { text: tr("Saved.") })}
        />
      ) : (
        <CueList
          onNew={() => begin(newCueDraft())}
          onEdit={(cue) => begin(editDraft(cue))}
          onDelete={(cue) => {
            deleteCue(cue.id);
            back("undoCue", { text: tr("Cue deleted."), undo: true });
          }}
          onDone={close}
        />
      )}
      <div className="markerNotice">
        <p role="status">{notice?.text}</p>
        {notice?.undo && (
          <Button
            id="undoCue"
            symbol="undo-2"
            onClick={() => {
              historyStep();
              back("addCue", { text: tr("Restored.") });
            }}
          >
            {tr("Undo")}
          </Button>
        )}
      </div>
    </dialog>
  );
}

/** Opens the routine's timed instructions. */
export function CueControls() {
  const open = useCueDialog((s) => s.open),
    count = useEditor((s) => s.data.cues?.length ?? 0);
  return (
    <>
      <Button
        id="cues"
        title={tr("Step cues")}
        aria-label={tr("Step cues") + (count ? `, ${count}` : "")}
        aria-haspopup="dialog"
        aria-expanded={open}
        symbol="message-square"
        onClick={() => showCues(true)}
      >
        <span>{tr("Cues")}</span>
        {count > 0 && <small>{count}</small>}
      </Button>
      {open && <CueDialog />}
    </>
  );
}
