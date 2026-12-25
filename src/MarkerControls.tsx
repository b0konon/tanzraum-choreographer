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
import { nudge } from "./Dialogs";
import { deleteMarker, jumpMarker, loopMarker, saveMarker } from "./markers";
import type { SongMarker } from "./model";
import { Button } from "./shared";
import "./marker-controls.css";

type Kind = "Bookmark" | "Section";
/** What the field shows, and the exact time behind it. */
export type TimeEntry = { text: string; value: number };
export type Draft = {
  id?: string;
  kind: Kind;
  name: string;
  start: TimeEntry;
  end: TimeEntry;
};
type Field = "name" | "start" | "end";
type Problem = { field: Field; text: string };

const showTime = (t: number) => fineClock(t, 2).replace(/0$/, "");
const entry = (value: number): TimeEntry => ({ text: showTime(value), value });

/** Reads 1:23.4 or plain seconds, with a point or a comma. */
export function parseTime(text: string) {
  const match = text
    .trim()
    .replace(",", ".")
    .match(/^(?:(\d+):)?(\d+\.?\d*|\.\d+)$/);
  if (!match) return NaN;
  const seconds = Number(match[2]);
  if (match[1] === undefined) return seconds;
  return seconds < 60 ? Number(match[1]) * 60 + seconds : NaN;
}

/** Says which field to fix and how. Core has the final say on saving. */
export function findProblem(
  { kind, name, start, end: stop }: Draft,
  total: number,
  previous?: SongMarker,
): Problem | null {
  if (!name.trim()) return { field: "name", text: "Enter a name." };
  if (name.trim().length > 80)
    return { field: "name", text: "Use up to 80 characters." };
  const fields: [Field, number, number?][] = [
    ["start", start.value, previous?.start],
  ];
  if (kind === "Section") fields.push(["end", stop.value, previous?.end]);
  for (const [field, value, saved] of fields) {
    if (!Number.isFinite(value))
      return { field, text: "Enter a time like 1:23.4, or seconds like 83.4." };
    // A marker left beyond a shortened routine keeps its times until changed.
    if (value > total && value !== saved)
      return { field, text: `The timeline ends at ${showTime(total)}.` };
  }
  if (kind === "Section" && stop.value - start.value < 0.1 - 1e-9)
    return {
      field: "end",
      text: `The end has to be at least 0.1 s after the start at ${showTime(start.value)}.`,
    };
  return null;
}

function defaultName(kind: Kind) {
  const names = new Set(get().data.markers?.map((m) => m.name));
  let n = 1;
  while (names.has(`${kind} ${n}`)) n++;
  return `${kind} ${n}`;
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
    end: marker.end === undefined ? { text: "", value: NaN } : entry(marker.end),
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
        <Button id="addBookmark" symbol="bookmark" onClick={() => onNew("Bookmark")}>
          <span>
            <b>Add bookmark</b>
            <em>At playhead, {fineClock(time)}</em>
          </span>
        </Button>
        <Button id="addSection" symbol="section" onClick={() => onNew("Section")}>
          <span>
            <b>Add section</b>
            <em>
              {a !== null && b !== null
                ? `From A–B, ${fineClock(a)} – ${fineClock(b)}`
                : "Set start and end"}
            </em>
          </span>
        </Button>
      </div>
      {markers.length ? (
        <ol className="markerList" aria-label="Sections and bookmarks by time">
          {markers.map((marker) => {
            const { id, name, start, end: stop } = marker;
            const lost = start > total,
              cut = !lost && stop !== undefined && stop > total,
              times =
                fineClock(start) +
                (stop === undefined ? "" : ` – ${fineClock(stop)}`),
              note = lost
                ? "After the end of the timeline. Edit its times to use it."
                : cut
                  ? "Ends after the timeline. Edit its end to loop it."
                  : null;
            return (
              <li key={id}>
                <Button
                  id={"marker-" + id}
                  className="markerJump"
                  symbol={stop === undefined ? "bookmark" : "section"}
                  title={lost ? note! : `Go to ${name}`}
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
                      {looping && a === start && b === stop && " · Looping"}
                    </em>
                    {note && <em className="warn">{note}</em>}
                  </span>
                </Button>
                {stop !== undefined && (
                  <Button
                    className="markerLoop"
                    title={note ?? `Loop ${name}`}
                    aria-label={`Loop ${name}`}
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
                  title={`Edit ${name}`}
                  aria-label={`Edit ${name}`}
                  symbol="pencil"
                  onClick={() => onEdit(marker)}
                />
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="hint">
          Bookmarks mark one moment. Sections have a start and an end, so you
          can loop them. Both are saved with the routine.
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
    total = useEditor(end),
    time = useEditor((s) => s.time);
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
  const guidance = (field: Field) =>
    problem?.field === field && (
      <p className="markerError" id={field + "Problem"} role="alert">
        {problem.text}
      </p>
    );
  const wrong = (field: Field) =>
    problem?.field === field && {
      "aria-invalid": true,
      "aria-describedby": field + "Problem",
    };
  const timeField = (key: "start" | "end", id: string, label: string) => {
    const step = (by: number) => {
      const { value } = draft[key];
      if (Number.isFinite(value))
        update({
          [key]: entry(Number(nudge(String(value), by, "0", String(total)))),
        });
    };
    return (
      <div>
        <label htmlFor={id}>{label}</label>
        <div className="stepper">
          <Button aria-label={`Decrease ${label} by 0.1`} onClick={() => step(-0.1)}>
            −
          </Button>
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            value={draft[key].text}
            {...wrong(key)}
            onChange={({ target: { value: text } }) =>
              update({ [key]: { text, value: parseTime(text) } })
            }
            onKeyDown={(e) => {
              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
              e.preventDefault();
              step(e.key === "ArrowUp" ? 0.1 : -0.1);
            }}
          />
          <Button aria-label={`Increase ${label} by 0.1`} onClick={() => step(0.1)}>
            +
          </Button>
        </div>
        <Button
          className="usePlayhead"
          aria-label={`Set ${label} to the playhead, ${fineClock(time)}`}
          onClick={() => update({ [key]: entry(time) })}
        >
          Use playhead
        </Button>
        {guidance(key)}
      </div>
    );
  };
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
      <div className="markerKind" role="group" aria-label="Type">
        {(["Bookmark", "Section"] as const).map((kind) => (
          <Button
            key={kind}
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
            {kind}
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
          {...wrong("name")}
          onChange={(e) => update({ name: e.target.value })}
        />
        {guidance("name")}
      </div>
      <div className="markerTimes">
        {timeField("start", "markerStart", section ? "Start" : "Time")}
        {section && timeField("end", "markerEnd", "End")}
      </div>
      <p className="hint">
        {section && length >= 0.1 - 1e-9
          ? `Lasts ${Number(length.toFixed(2))} s. `
          : ""}
        Type minutes and seconds like 1:23.4, or just seconds.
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
            Delete
          </Button>
        )}
        <button id="saveMarker" className="primary">
          {previous ? "Save changes" : `Add ${draft.kind.toLowerCase()}`}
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
    focusNext = useRef("");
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
            title="Back to the list"
            aria-label="Back to the list"
            symbol="chevron-left"
            onClick={cancel}
          />
        )}
        <span id="markerHeading">
          {!draft
            ? "Sections & bookmarks"
            : (draft.id ? "Edit " : "New ") +
              (draft.kind === "Section" ? "section" : "bookmark")}
        </span>
        <div className="space" />
        <Button
          id="closeMarkers"
          title="Close"
          aria-label="Close"
          symbol="x"
          onClick={close}
        />
      </div>
      {draft ? (
        <MarkerForm
          initial={draft}
          onSaved={(id) => back("marker-" + id, { text: "Saved." })}
          onDelete={(marker) => {
            deleteMarker(marker.id);
            back("undoMarker", { text: `Deleted “${marker.name}”.`, undo: true });
          }}
        />
      ) : (
        <MarkerList
          onNew={(kind) => begin(newDraft(kind))}
          onEdit={(marker) => begin(editDraft(marker))}
          onDone={close}
        />
      )}
      <div className="markerNotice">
        <p role="status">{notice?.text}</p>
        {notice?.undo && (
          <Button
            id="undoMarker"
            symbol="undo-2"
            onClick={() => {
              historyStep();
              back("addBookmark", { text: "Restored." });
            }}
          >
            Undo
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
        title="Sections and bookmarks"
        aria-label={"Sections and bookmarks" + (count ? `, ${count}` : "")}
        aria-haspopup="dialog"
        aria-expanded={open}
        symbol="bookmark"
        onClick={() => {
          set({ playing: false });
          show(true);
        }}
      >
        <span>Sections</span>
        {count > 0 && <small>{count}</small>}
      </Button>
      {open && <MarkerDialog opener={opener} onClose={() => show(false)} />}
    </>
  );
}
