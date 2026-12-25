import { tr, quantity } from "./i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { deleteCount, saveCount } from "./countActions";
import { countAt, nextCount } from "./counts";
import { CountChoice, CountTapper, type Tap } from "./CountTapper";
import {
  end,
  fineClock,
  get,
  historyStep,
  seek,
  set,
  useEditor,
} from "./editor";
import type { CountMarker, Routine } from "./model";
import { Button } from "./shared";
import {
  entry,
  showTime,
  SongTimeField,
  timeProblem,
  type TimeEntry,
} from "./SongTime";
import "./marker-controls.css";
import "./count-controls.css";

// Smaller screens open the counts from the list of sections instead.
const useCountDialog = create(() => ({ open: false }));
export function showCounts(open: boolean) {
  if (open) set({ playing: false });
  useCountDialog.setState({ open });
}

export type CountDraft = {
  id?: string;
  time: TimeEntry;
  count: number;
  picked: boolean; // Chosen by hand, so a new time won't change it.
  note: string;
};
type Problem = { field: "time" | "note"; text: string };

export function newCountDraft(): CountDraft {
  const { data, time } = get();
  return {
    time: entry(time),
    count: nextCount(data, time),
    picked: false,
    note: "",
  };
}

const editDraft = ({
  id,
  time,
  count,
  note = "",
}: CountMarker): CountDraft => ({
  id,
  time: entry(time),
  count,
  picked: true,
  note,
});

/** Moves a draft, and its count along if that was only suggested. */
export function retime(
  draft: CountDraft,
  time: TimeEntry,
  data: Routine,
): CountDraft {
  const { value } = time;
  return draft.picked || !Number.isFinite(value)
    ? { ...draft, time }
    : { ...draft, time, count: nextCount(data, value) };
}

/** Says which field to fix and how. Core has the final say on saving. */
export function findCountProblem(
  { id, time: { value }, note }: CountDraft,
  counts: CountMarker[] = [],
  total: number,
): Problem | null {
  const previous = counts.find((marker) => marker.id === id);
  const text = timeProblem(value, total, previous?.time);
  if (text) return { field: "time", text };
  if (counts.some((marker) => marker !== previous && marker.time === value))
    return {
      field: "time",
      text: tr(
        "There is already a count at {0}. Choose another time.",
        showTime(value),
      ),
    };
  if (note.trim().length > 120)
    return { field: "note", text: tr("Use up to 120 characters.") };
  return null;
}

export function CountList({
  onEdit,
  onNew,
  onTap,
  onDelete,
  onDone,
}: {
  onEdit: (marker: CountMarker) => void;
  onNew: () => void;
  onTap: () => void;
  onDelete: (marker: CountMarker) => void;
  onDone: () => void;
}) {
  const data = useEditor((s) => s.data),
    time = useEditor((s) => s.time),
    total = useEditor(end);
  const current = countAt(data, time);
  return (
    <>
      <div className="markerAdd">
        <Button id="tapCounts" symbol="music-2" onClick={onTap}>
          <span>
            <b>{tr("Tap along")}</b>
            <em>{tr("While the song plays")}</em>
          </span>
        </Button>
        <Button id="addCount" symbol="plus" onClick={onNew}>
          <span>
            <b>
              {tr("Add count") + " "}
              {nextCount(data, time)}
            </b>
            <em>
              {tr("At playhead,") + " "}
              {fineClock(time)}
            </em>
          </span>
        </Button>
      </div>
      {data.counts?.length ? (
        <ol className="markerList countList" aria-label={tr("Counts by time")}>
          {data.counts.map((marker) => {
            const { id, time, count, note } = marker;
            const lost = time > total,
              // Tells apart the many counts with the same number.
              at = fineClock(time, 2),
              label = tr("count {0}, {1}", count, at);
            return (
              <li key={id}>
                <Button
                  id={"count-" + id}
                  className="markerJump"
                  title={
                    lost
                      ? tr("After the end of the timeline")
                      : tr("Go to {0}", at)
                  }
                  aria-disabled={lost}
                  aria-current={marker === current ? "true" : undefined}
                  onClick={() => {
                    if (lost) return;
                    set({ playing: false, loop: false, rangeLoop: false });
                    seek(time);
                    onDone();
                  }}
                >
                  <i className={count === 1 ? "one" : undefined} aria-hidden>
                    {count}
                  </i>
                  <span>
                    <b>
                      <span className="srOnly">
                        {tr("Count") + " "}
                        {count},{" "}
                      </span>
                      {at}
                    </b>
                    {note && <em>{note}</em>}
                    {lost && (
                      <em className="warn">
                        {tr(
                          "After the end of the timeline. Edit its time to use it.",
                        )}
                      </em>
                    )}
                  </span>
                </Button>
                <Button
                  id={"edit-count-" + id}
                  title={tr("Edit count")}
                  aria-label={tr("Edit {0}", label)}
                  symbol="pencil"
                  onClick={() => onEdit(marker)}
                />
                <Button
                  title={tr("Delete count")}
                  aria-label={tr("Delete {0}", label)}
                  symbol="trash-2"
                  onClick={() => onDelete(marker)}
                />
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="hint">
          {tr(
            "Counts put the numbers 1 to 8 on the timeline, exactly where you set them. Tap them while the song plays, or add them one at a time.",
          )}
        </p>
      )}
    </>
  );
}

const inputs = { time: "countTime", note: "countNote" };

export function CountForm({
  initial,
  onSaved,
}: {
  initial: CountDraft;
  onSaved: (id: string) => void;
}) {
  const data = useEditor((s) => s.data),
    total = useEditor(end);
  const [draft, change] = useState(initial),
    [tried, attempt] = useState(false),
    [refusal, refuse] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const problem = tried ? findCountProblem(draft, data.counts, total) : null,
    noteProblem = problem?.field === "note" && problem.text;
  const update = (next: CountDraft) => {
    refuse("");
    change(next);
  };
  useLayoutEffect(() => {
    // The chosen count comes first. It opens no on-screen keyboard.
    form.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
  }, []);
  function save() {
    const found = findCountProblem(draft, data.counts, total);
    attempt(true);
    if (found) {
      document.getElementById(inputs[found.field])?.focus();
      return;
    }
    const { id, count, time } = draft,
      note = draft.note.trim(),
      known = new Set(data.counts?.map((marker) => marker.id));
    const error = saveCount({
      ...(id !== undefined && { id }),
      time: time.value,
      count,
      ...(note && { note }),
    });
    if (error) return refuse(error);
    onSaved(
      id ??
        get().data.counts?.find((marker) => !known.has(marker.id))?.id ??
        "",
    );
  }
  return (
    <form
      id="countForm"
      ref={form}
      aria-labelledby="countHeading"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div>
        <CountChoice
          legend={tr("Count")}
          name="count"
          value={draft.count}
          onChange={(count) => update({ ...draft, count, picked: true })}
        />
        {!draft.picked && (
          <p className="hint">
            {data.counts?.some(({ time }) => time < draft.time.value)
              ? tr("Suggested to follow the count before it.")
              : tr("Suggested, since no count comes before it.")}
          </p>
        )}
      </div>
      <div>
        <SongTimeField
          id={inputs.time}
          label={tr("Time")}
          value={draft.time}
          problem={problem?.field === "time" ? problem.text : undefined}
          onChange={(time) => update(retime(draft, time, data))}
        />
        <p className="hint">
          {tr("Type seconds like 83.4, or minutes and seconds like 1:23.4.")}
        </p>
      </div>
      <div>
        <label htmlFor={inputs.note}>{tr("Note (optional)")}</label>
        <input
          id={inputs.note}
          maxLength={120}
          autoComplete="off"
          enterKeyHint="done"
          value={draft.note}
          {...(noteProblem && {
            "aria-invalid": true,
            "aria-describedby": "countNoteProblem",
          })}
          onChange={(e) => update({ ...draft, note: e.target.value })}
        />
        {noteProblem && (
          <p className="markerError" id="countNoteProblem" role="alert">
            {noteProblem}
          </p>
        )}
      </div>
      {refusal && (
        <p className="markerError" role="alert">
          {refusal}
        </p>
      )}
      <div className="markerActions">
        <button id="saveCount" className="primary">
          {draft.id ? tr("Save changes") : tr("Add count")}
        </button>
      </div>
    </form>
  );
}

function CountDialog() {
  const dialog = useRef<HTMLDialogElement>(null),
    focusNext = useRef("");
  const [draft, edit] = useState<CountDraft | null>(null),
    // Null unless tapping along.
    [taps, collect] = useState<Tap[] | null>(null),
    [unlooped, unloop] = useState(false),
    [warning, warn] = useState(""),
    [notice, notify] = useState<{ text: string; undo?: boolean } | null>(null);
  useLayoutEffect(() => {
    dialog.current?.showModal();
    // Long lists open where the song is.
    dialog.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "center" });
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
    if (draft || taps || !focusNext.current) return;
    (
      document.getElementById(focusNext.current) ??
      document.getElementById("addCount")
    )?.focus();
    focusNext.current = "";
  });
  function back(focus: string, news: typeof notice = null) {
    focusNext.current = focus;
    notify(news);
    warn("");
    edit(null);
    collect(null);
  }
  /** Taps only go away on purpose. Anything else asks what to do with them. */
  function keepTaps() {
    if (!taps?.length) return false;
    set({ playing: false });
    warn(tr("Save or discard your taps first."));
    document.getElementById("saveTaps")?.focus();
    return true;
  }
  function cancel() {
    if (keepTaps()) return;
    set({ playing: false });
    back(
      taps ? "tapCounts" : draft?.id ? "edit-count-" + draft.id : "addCount",
    );
  }
  const close = () => {
    if (!keepTaps()) dialog.current?.close();
  };
  return (
    <dialog
      id="countDialog"
      aria-labelledby="countHeading"
      ref={dialog}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== "Escape" || !(draft || taps)) return;
        // Browsers let a second Escape in a row past onCancel.
        e.preventDefault();
        cancel();
      }}
      onCancel={(e) => {
        if (!draft && !taps) return;
        e.preventDefault();
        cancel();
      }}
      onClose={() => {
        if (taps?.length) {
          dialog.current?.showModal();
          keepTaps();
          return;
        }
        set({ playing: false });
        showCounts(false);
        const opener = document.getElementById("counts");
        (opener?.offsetParent
          ? opener
          : document.getElementById("markers")
        )?.focus();
      }}
    >
      <div className="heading">
        {(draft || taps) && (
          <Button
            id="countBack"
            title={tr("Back to the list")}
            aria-label={tr("Back to the list")}
            symbol="chevron-left"
            onClick={cancel}
          />
        )}
        <span id="countHeading">
          {taps
            ? tr("Tap along")
            : !draft
              ? tr("Counts")
              : draft.id
                ? tr("Edit count")
                : tr("New count")}
        </span>
        <div className="space" />
        <Button
          id="closeCounts"
          title={tr("Close")}
          aria-label={tr("Close")}
          symbol="x"
          onClick={close}
        />
      </div>
      {taps ? (
        <CountTapper
          taps={taps}
          unlooped={unlooped}
          warning={warning}
          onTaps={(taps) => {
            warn("");
            collect(taps);
          }}
          onSaved={(n) =>
            back("tapCounts", {
              text: tr("Saved {0}.", quantity(n, "count")),
              undo: true,
            })
          }
          onDiscard={() => {
            set({ playing: false });
            back(
              "tapCounts",
              taps.length ? { text: tr("Taps discarded.") } : null,
            );
          }}
        />
      ) : draft ? (
        <CountForm
          initial={draft}
          onSaved={(id) => back("count-" + id, { text: tr("Saved.") })}
        />
      ) : (
        <CountList
          onNew={() => {
            notify(null);
            edit(newCountDraft());
          }}
          onTap={() => {
            const { loop, rangeLoop } = get();
            unloop(loop || rangeLoop);
            set({ loop: false, rangeLoop: false });
            notify(null);
            collect([]);
          }}
          onEdit={(marker) => {
            notify(null);
            edit(editDraft(marker));
          }}
          onDelete={(marker) => {
            deleteCount(marker.id);
            back("undoCount", { text: tr("Count deleted."), undo: true });
          }}
          onDone={close}
        />
      )}
      <div className="markerNotice">
        <p role="status">{notice?.text}</p>
        {notice?.undo && (
          <Button
            id="undoCount"
            symbol="undo-2"
            onClick={() => {
              historyStep();
              back("addCount", { text: tr("Undone.") });
            }}
          >
            {tr("Undo")}
          </Button>
        )}
      </div>
    </dialog>
  );
}

/** Opens the routine's hand-set counts. */
export function CountControls() {
  const open = useCountDialog((s) => s.open),
    count = useEditor((s) => s.data.counts?.length ?? 0);
  return (
    <>
      <Button
        id="counts"
        title={tr("Counts")}
        aria-label={tr("Counts") + (count ? `, ${count}` : "")}
        aria-haspopup="dialog"
        aria-expanded={open}
        symbol="list-ordered"
        onClick={() => showCounts(true)}
      >
        <span>{tr("Counts")}</span>
      </Button>
      {open && <CountDialog />}
    </>
  );
}
