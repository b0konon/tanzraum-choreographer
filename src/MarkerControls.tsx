import { tr } from "./i18n";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  end,
  fineClock,
  get,
  historyStep,
  set,
  start as formationStart,
  useEditor,
} from "./editor";
import { showCounts } from "./CountControls";
import { showCues } from "./CueControls";
import { deleteMarker, jumpMarker, loopMarker, saveMarker } from "./markers";
import type { SongMarker } from "./model";
import { Button } from "./shared";
import {
  entry,
  showTime,
  SongTimeField,
  timeProblem,
  type TimeEntry,
} from "./SongTime";
import "./marker-controls.css";

type Kind = "Bookmark" | "Section";
export type Draft = {
  id?: string;
  kind: Kind;
  name: string;
  start: TimeEntry;
  end: TimeEntry;
};
type Field = "name" | "start" | "end";
type Problem = { field: Field; text: string };

/** Says which field to fix and how. Core has the final say on saving. */
export function findProblem(
  { kind, name, start, end: stop }: Draft,
  total: number,
  previous?: SongMarker,
): Problem | null {
  if (!name.trim()) return { field: "name", text: tr("Enter a name.") };
  if (name.trim().length > 80)
    return { field: "name", text: tr("Use up to 80 characters.") };
  const fields: [Field, number, number?][] = [
    ["start", start.value, previous?.start],
  ];
  if (kind === "Section") fields.push(["end", stop.value, previous?.end]);
  for (const [field, value, saved] of fields) {
    const text = timeProblem(value, total, saved);
    if (text) return { field, text };
  }
  if (kind === "Section" && stop.value - start.value < 0.1 - 1e-9)
    return {
      field: "end",
      text: tr(
        "The end has to be at least 0.1 s after the start at {0}.",
        showTime(start.value),
      ),
    };
  return null;
}

function defaultName(kind: Kind) {
  const names = new Set(get().data.markers?.map((m) => m.name));
  let n = 1;
  while (names.has(`${tr(kind)} ${n}`)) n++;
  return `${tr(kind)} ${n}`;
}

/** The marked A–B, or else from the playhead to the end of its formation. */
function defaultSpan() {
  const { loopA, loopB, index, time, data } = get();
  if (loopA !== null && loopB !== null) return [loopA, loopB];
  const edge =
    index === data.forms.length - 1 ? end() : formationStart(index + 1);
  return [edge - time >= 0.1 ? time : formationStart(index), edge];
}

export function newDraft(kind: Kind): Draft {
  const [from, to] = defaultSpan();
  return {
    kind,
    name: defaultName(kind),
    start: entry(kind === "Section" ? from : get().time),
    end: entry(to),
  };
}

function editDraft(marker: SongMarker): Draft {
  return {
    id: marker.id,
    kind: marker.end === undefined ? "Bookmark" : "Section",
    name: marker.name,
    start: entry(marker.start),
    end:
      marker.end === undefined ? { text: "", value: NaN } : entry(marker.end),
  };
}

export function MarkerList({
  onEdit,
  onNew,
  onDone,
}: {
  onEdit: (marker: SongMarker) => void;
  onNew: (kind: Kind) => void;
  onDone: () => void;
}) {
  const markers = useEditor((s) => s.data.markers) ?? [],
    time = useEditor((s) => s.time),
    total = useEditor(end),
    a = useEditor((s) => s.loopA),
    b = useEditor((s) => s.loopB),
    looping = useEditor((s) => s.rangeLoop);
  return (
    <>
      <div className="markerAdd">
        <Button
          id="addBookmark"
          symbol="bookmark"
          onClick={() => onNew("Bookmark")}
        >
          <span>
            <b>{tr("Add bookmark")}</b>
            <em>
              {tr("At playhead,") + " "}
              {fineClock(time)}
            </em>
          </span>
        </Button>
        <Button
          id="addSection"
          symbol="section"
          onClick={() => onNew("Section")}
        >
          <span>
            <b>{tr("Add section")}</b>
            <em>
              {a !== null && b !== null
                ? tr("From A–B, {0} – {1}", fineClock(a), fineClock(b))
                : tr("Set start and end")}
            </em>
          </span>
        </Button>
      </div>
      {markers.length ? (
        <ol
          className="markerList"
          aria-label={tr("Sections and bookmarks by time")}
        >
          {markers.map((marker) => {
            const { id, name, start, end: stop } = marker;
            const lost = start > total,
              cut = !lost && stop !== undefined && stop > total,
              times =
                fineClock(start) +
                (stop === undefined ? "" : ` – ${fineClock(stop)}`),
              note = lost
                ? tr("After the end of the timeline. Edit its times to use it.")
                : cut
                  ? tr("Ends after the timeline. Edit its end to loop it.")
                  : null;
            return (
              <li key={id}>
                <Button
                  id={"marker-" + id}
                  className="markerJump"
                  symbol={stop === undefined ? "bookmark" : "section"}
                  title={lost ? note! : tr("Go to {0}", name)}
                  aria-disabled={lost}
                  onClick={() => {
                    if (lost) return;
                    jumpMarker(id);
                    onDone();
                  }}
                >
                  <span>
                    <b>{name}</b>
                    <em>
                      {times}
                      {looping &&
                        a === start &&
                        b === stop &&
                        " " + tr("· Looping")}
                    </em>
                    {note && <em className="warn">{note}</em>}
                  </span>
                </Button>
                {stop !== undefined && (
                  <Button
                    className="markerLoop"
                    title={note ?? tr("Loop {0}", name)}
                    aria-label={tr("Loop {0}", name)}
                    aria-disabled={note !== null}
                    symbol="repeat-2"
                    onClick={() => {
                      if (note) return;
                      loopMarker(id);
                      onDone();
                    }}
                  />
                )}
                <Button
                  id={"edit-marker-" + id}
                  title={tr("Edit {0}", name)}
                  aria-label={tr("Edit {0}", name)}
                  symbol="pencil"
                  onClick={() => onEdit(marker)}
                />
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="hint">
          {tr(
            "Bookmarks mark one moment. Sections have a start and an end, so you can loop them. Both are saved with the routine.",
          )}
        </p>
      )}
    </>
  );
}

export function MarkerForm({
  initial,
  onSaved,
  onDelete,
}: {
  initial: Draft;
  onSaved: (id: string) => void;
  onDelete: (marker: SongMarker) => void;
}) {
  const markers = useEditor((s) => s.data.markers),
    total = useEditor(end);
  const [draft, change] = useState(initial),
    [tried, attempt] = useState(false),
    [refusal, refuse] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const previous = markers?.find((m) => m.id === draft.id);
  const problem = tried ? findProblem(draft, total, previous) : null;
  const section = draft.kind === "Section",
    length = draft.end.value - draft.start.value;
  const update = (part: Partial<Draft>) => {
    refuse("");
    change({ ...draft, ...part });
  };
  useLayoutEffect(() => {
    // Naming comes first with a keyboard. On touch, typing is optional and
    // the on-screen keyboard would cover the times.
    if (!matchMedia("(pointer: fine)").matches) form.current?.focus();
    else form.current?.querySelector<HTMLInputElement>("#markerName")?.select();
  }, []);
  function save() {
    const found = findProblem(draft, total, previous);
    attempt(true);
    if (found) {
      const id = { name: "markerName", start: "markerStart", end: "markerEnd" };
      document.getElementById(id[found.field])?.focus();
      return;
    }
    const known = new Set(markers?.map((m) => m.id));
    const error = saveMarker({
      id: draft.id,
      name: draft.name.trim(),
      start: draft.start.value,
      ...(section && { end: draft.end.value }),
    });
    if (error) return refuse(error);
    onSaved(
      draft.id ?? get().data.markers?.find((m) => !known.has(m.id))?.id ?? "",
    );
  }
  const nameProblem = problem?.field === "name" ? problem.text : null;
  const timeField = (key: "start" | "end", id: string, label: string) => (
    <SongTimeField
      id={id}
      label={label}
      value={draft[key]}
      problem={problem?.field === key ? problem.text : undefined}
      onChange={(value) => update({ [key]: value })}
    />
  );
  return (
    <form
      id="markerForm"
      ref={form}
      tabIndex={-1}
      aria-labelledby="markerHeading"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="markerKind" role="group" aria-label={tr("Type")}>
        {(["Bookmark", "Section"] as const).map((kind) => (
          <Button
            key={tr(kind)}
            symbol={kind === "Section" ? "section" : "bookmark"}
            aria-pressed={draft.kind === kind}
            onClick={() => {
              if (kind === draft.kind) return;
              const part: Partial<Draft> = { kind };
              if (draft.name === defaultName(draft.kind))
                part.name = defaultName(kind);
              // Suggest an end unless there is one that already fits.
              if (kind === "Section" && !(length >= 0.1)) {
                const from = draft.start.value,
                  edge = defaultSpan()[1];
                part.end = entry(edge - from >= 0.1 ? edge : total);
              }
              update(part);
            }}
          >
            {tr(kind)}
          </Button>
        ))}
      </div>
      <div>
        <label htmlFor="markerName">Name</label>
        <input
          id="markerName"
          maxLength={80}
          autoComplete="off"
          enterKeyHint="done"
          value={draft.name}
          {...(nameProblem && {
            "aria-invalid": true,
            "aria-describedby": "nameProblem",
          })}
          onChange={(e) => update({ name: e.target.value })}
        />
        {nameProblem && (
          <p className="markerError" id="nameProblem" role="alert">
            {nameProblem}
          </p>
        )}
      </div>
      <div className="markerTimes">
        {timeField("start", "markerStart", section ? "Start" : tr("Time"))}
        {section && timeField("end", "markerEnd", tr("End"))}
      </div>
      <p className="hint">
        {section && length >= 0.1 - 1e-9
          ? tr("Lasts {0} s.", Number(length.toFixed(2))) + " "
          : ""}
        {tr("Type minutes and seconds like 1:23.4, or just seconds.")}
      </p>
      {refusal && (
        <p className="markerError" role="alert">
          {refusal}
        </p>
      )}
      <div className="markerActions">
        {previous && (
          <Button
            id="deleteMarker"
            className="danger"
            symbol="trash-2"
            onClick={() => onDelete(previous)}
          >
            {tr("Delete")}
          </Button>
        )}
        <button id="saveMarker" className="primary">
          {previous
            ? tr("Save changes")
            : tr(section ? "Add section" : "Add bookmark")}
        </button>
      </div>
    </form>
  );
}

function MarkerDialog({
  opener,
  onClose,
}: {
  opener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    focusNext = useRef(""),
    cues = useEditor((s) => s.data.cues?.length ?? 0),
    counts = useEditor((s) => s.data.counts?.length ?? 0);
  const [draft, edit] = useState<Draft | null>(null),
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
    if (draft || !focusNext.current) return;
    (
      document.getElementById(focusNext.current) ??
      document.getElementById("addBookmark")
    )?.focus();
    focusNext.current = "";
  });
  function close() {
    dialog.current?.close();
    // Safari doesn't focus tapped buttons, so it has nothing to restore.
    opener.current?.focus();
  }
  function begin(next: Draft) {
    notify(null);
    edit(next);
  }
  function back(focus: string, news: typeof notice = null) {
    focusNext.current = focus;
    notify(news);
    edit(null);
  }
  const cancel = () =>
    back(
      draft?.id
        ? "edit-marker-" + draft.id
        : draft?.kind === "Section"
          ? "addSection"
          : "addBookmark",
    );
  return (
    <dialog
      id="markerDialog"
      aria-labelledby="markerHeading"
      ref={dialog}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        if (!draft) return;
        e.preventDefault();
        cancel();
      }}
      onClose={onClose}
    >
      <div className="heading">
        {draft && (
          <Button
            id="markerBack"
            title={tr("Back to the list")}
            aria-label={tr("Back to the list")}
            symbol="chevron-left"
            onClick={cancel}
          />
        )}
        <span id="markerHeading">
          {!draft
            ? tr("Sections & bookmarks")
            : draft.kind === "Section"
              ? tr(draft.id ? "Edit section" : "New section")
              : tr(draft.id ? "Edit bookmark" : "New bookmark")}
        </span>
        <div className="space" />
        <Button
          id="closeMarkers"
          title={tr("Close")}
          aria-label={tr("Close")}
          symbol="x"
          onClick={close}
        />
      </div>
      {draft ? (
        <MarkerForm
          initial={draft}
          onSaved={(id) => back("marker-" + id, { text: tr("Saved.") })}
          onDelete={(marker) => {
            deleteMarker(marker.id);
            back("undoMarker", {
              text: tr("Deleted “{0}”.", marker.name),
              undo: true,
            });
          }}
        />
      ) : (
        <MarkerList
          onNew={(kind) => begin(newDraft(kind))}
          onEdit={(marker) => begin(editDraft(marker))}
          onDone={close}
        />
      )}
      {!draft && (
        <>
          <Button
            id="openCues"
            symbol="message-square"
            onClick={() => {
              close();
              showCues(true);
            }}
          >
            {tr("Step cues")}
            {cues > 0 && ` (${cues})`}
          </Button>
          <Button
            id="openCounts"
            symbol="list-ordered"
            onClick={() => {
              close();
              showCounts(true);
            }}
          >
            {tr("Counts")}
            {counts > 0 && ` (${counts})`}
          </Button>
        </>
      )}
      <div className="markerNotice">
        <p role="status">{notice?.text}</p>
        {notice?.undo && (
          <Button
            id="undoMarker"
            symbol="undo-2"
            onClick={() => {
              historyStep();
              back("addBookmark", { text: tr("Restored.") });
            }}
          >
            {tr("Undo")}
          </Button>
        )}
      </div>
    </dialog>
  );
}

/** Opens the routine's named sections and bookmarks. */
export function MarkerControls() {
  const [open, show] = useState(false),
    count = useEditor((s) => s.data.markers?.length ?? 0),
    opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        id="markers"
        ref={opener}
        title={tr("Sections and bookmarks")}
        aria-label={tr("Sections and bookmarks") + (count ? `, ${count}` : "")}
        aria-haspopup="dialog"
        aria-expanded={open}
        symbol="bookmark"
        onClick={() => {
          set({ playing: false });
          show(true);
        }}
      >
        <span>{tr("Sections")}</span>
        {count > 0 && <small>{count}</small>}
      </Button>
      {open && <MarkerDialog opener={opener} onClose={() => show(false)} />}
    </>
  );
}
