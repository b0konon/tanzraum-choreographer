import { language, number, quantity, tr } from "./i18n";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { fineClock, get, historyStep, set, start, useEditor } from "./editor";
import { copyRange, pasteRange, useRangeClipboard } from "./formationRanges";
import { mirrorRange } from "./mirrorRange";
import type { Formation } from "./model";
import {
  cutImpact,
  pasteImpact,
  pick,
  rangeSeconds,
  type Impact,
  type PasteMode,
  type Picked,
} from "./rangeImpact";
import { Leave, MainAction, SheetBar } from "./Modal";
import { Button, Mini } from "./shared";
import { Segments } from "./ToolMenu";
import "./range.css";

const secs = (n: number) => number(Number(n.toFixed(2))) + " s";
const at = (t: number) => fineClock(t, 2).replace(/0$/, "");
const count = (n: number) => quantity(n, "formation");
const quoted = (names: string[]) =>
  names.map((n) => `“${n}”`).join(" " + tr("and") + " ");
const one = (i: number): Picked => ({ first: i, last: i, anchor: null });

export function RangeButton({
  id,
  onOpen,
}: {
  id: string;
  onOpen: (from: HTMLButtonElement) => void;
}) {
  const held = useRangeClipboard()?.length;
  return (
    <Button
      id={id}
      className="rangeOpen"
      symbol="formation-range"
      title={tr("Copy, cut and paste several formations")}
      aria-label={
        tr("Copy and paste formations") +
        (held ? tr(", {0} copied", count(held)) : "")
      }
      aria-haspopup="dialog"
      onClick={(e) => onOpen(e.currentTarget)}
    >
      <span className="brief">{tr("Copy range")}</span>
      <span className="whole">{tr("Copy and paste formations")}</span>
      {held && <small>{held}</small>}
    </Button>
  );
}

function ImpactNote({ impact }: { impact: Impact }) {
  const { shift, later, length, reset, jumps } = impact;
  const moved = Math.abs(shift) > 1e-6;
  return (
    <>
      <p>
        {!later ? (
          tr("No later formations to move.")
        ) : moved ? (
          <>
            {tr("Later formations start")}{" "}
            <b>
              {secs(Math.abs(shift))} {tr(shift > 0 ? "later" : "earlier")}
            </b>
            . {later.index + 1} · {later.name}: {at(later.from)} →{" "}
            {at(later.to)}.
          </>
        ) : (
          tr("Later formations keep their times.")
        )}{" "}
        {moved && (
          <>
            {tr("Total") + " "}
            {at(length.from)} → {at(length.to)}.{" "}
          </>
        )}
        {tr("Music and song markers stay put.")}
      </p>
      {reset.length > 0 && (
        <p>
          {tr("Custom paths and timing reset for the move out of") + " "}
          {quoted(reset)}
          {tr(", because it leads somewhere new.")}
        </p>
      )}
      {jumps.length > 0 && (
        <p className="warn">
          {quoted(jumps)} {tr(jumps.length === 1 ? "has" : "have")}
          {" " + tr("no travel time, so dancers jump to the next formation.")}
        </p>
      )}
    </>
  );
}

const names = {
  before: "Before",
  after: "After",
  replace: "Replace",
} as const;

type View = {
  tab: "copy" | "paste";
  source: Picked;
  target: Picked;
  mode: PasteMode;
};

/** The formations to choose from, by tapping or with the menus above. */
function RangeList({
  picked,
  single,
  mode,
  onPick,
}: {
  picked: Picked;
  single: boolean;
  mode?: PasteMode;
  onPick: (picked: Picked) => void;
}) {
  const data = useEditor((s) => s.data);
  const { first, last, anchor } = picked;
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // Moves only the list. On short screens it isn't a scroller of its own,
    // and the choices above it should stay in view.
    const box = list.current,
      row = box?.children[first] as HTMLElement | undefined;
    if (!box || !row) return;
    const over = row.offsetTop + row.offsetHeight - box.clientHeight;
    box.scrollTop = Math.min(row.offsetTop, Math.max(box.scrollTop, over));
  }, [first]);
  const menu = (
    label: string,
    id: string,
    value: number,
    change: (i: number) => void,
  ) => (
    <label htmlFor={id} className="field">
      {label}
      <select
        id={id}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      >
        {data.forms.map((f, i) => (
          <option key={i} value={i}>
            {i + 1} · {f.name}
          </option>
        ))}
      </select>
    </label>
  );
  const range = (a: number, b: number) =>
    onPick({ first: a, last: b, anchor: null });
  return (
    <>
      <div className="rangeMenus rows">
        {single ? (
          menu(
            mode === "before" ? tr("Insert before") : tr("Insert after"),
            "rangeTarget",
            first,
            (i) => range(i, i),
          )
        ) : (
          <>
            {menu(tr("From"), "rangeFrom", first, (i) =>
              range(i, Math.max(i, last)),
            )}
            {menu(tr("To"), "rangeTo", last, (i) =>
              range(Math.min(i, first), i),
            )}
          </>
        )}
      </div>
      <p className="hint" id="rangeHint" role="status">
        {single
          ? tr("Tap a formation to choose the spot.")
          : anchor !== null
            ? tr("Starts at {0}. Now tap the last formation.", anchor + 1)
            : tr("Tap the first formation, then the last.")}
      </p>
      <ol
        className="rangeList rows"
        ref={list}
        aria-label={tr("Formations")}
        aria-describedby="rangeHint"
      >
        {data.forms.map((f, i) => {
          const chosen = i >= first && i <= last;
          return (
            <li
              key={i}
              className={
                single && chosen
                  ? "insert-" + mode
                  : mode === "replace" && chosen
                    ? "replacing"
                    : ""
              }
            >
              <Button
                data-range={i}
                aria-pressed={chosen}
                onClick={(e) =>
                  onPick(single ? one(i) : pick(picked, i, e.shiftKey))
                }
              >
                <small>{i + 1}</small>
                <Mini data={data} points={f.points} wings={f.wings} />
                <span>
                  <b>{f.name}</b>
                  <em>
                    {at(start(i, data))} · {secs(f.duration)}
                  </em>
                </span>
              </Button>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Clipboard({ clip }: { clip: Formation[] }) {
  const data = useEditor((s) => s.data);
  return (
    <div className="rangeClip rows">
      <p>
        <b>
          {count(clip.length)}
          {" " + tr("ready to paste")}
        </b>
        <em>{secs(rangeSeconds(clip, { first: 0, last: clip.length - 1 }))}</em>
      </p>
      <ol aria-label={tr("Copied formations")} tabIndex={0}>
        {clip.map((f, i) => (
          <li key={i}>
            <Mini data={data} points={f.points} wings={f.wings} />
            <span>{f.name}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function RangePanel({
  initial,
  onClose,
}: {
  initial?: Partial<View>;
  onClose: () => void;
}) {
  const forms = useEditor((s) => s.data.forms),
    clip = useRangeClipboard();
  const [view, show] = useState<View>(() => {
    const here = one(get().index);
    return {
      tab: clip ? "paste" : "copy",
      source: here,
      target: here,
      mode: "after",
      ...initial,
    };
  });
  const [mirror, flip] = useState(false),
    [confirming, confirm] = useState(false),
    [error, fail] = useState<string | null>(null),
    [notice, notify] = useState<{ text: string; undo?: View } | null>(null);
  const panel = useRef<HTMLDivElement>(null),
    focusing = useRef("");
  // Buttons swap places as steps finish. Focus follows to the next one.
  useLayoutEffect(() => {
    if (!focusing.current) return;
    panel.current?.querySelector<HTMLElement>(focusing.current)?.focus();
    focusing.current = "";
  });
  const { source, target, mode } = view,
    tab = clip ? view.tab : "copy";
  const block = useMemo(
    () => clip && (mirror ? mirrorRange(clip) : clip),
    [clip, mirror],
  );
  function change(part: Partial<View>) {
    show({ ...view, ...part });
    confirm(false);
    fail(null);
    notify(null);
  }
  const size = source.last - source.first + 1,
    all = size === forms.length,
    replaced = target.last - target.first + 1;
  const cutting = useMemo(
    () => (all ? null : cutImpact(forms, source)),
    [forms, source, all],
  );
  const pasting = useMemo(
    () => block && pasteImpact(forms, target, mode, block),
    [forms, target, mode, block],
  );

  function copy(cut: boolean) {
    const problem = copyRange(source.first, source.last, cut);
    if (problem) return fail(problem);
    const left = get().data.forms.length;
    // A cut leaves the insertion point in the gap it made.
    change({
      tab: "paste",
      ...(!cut
        ? { target: one(source.last), mode: "after" }
        : source.first < left
          ? { target: one(source.first), mode: "before" }
          : { target: one(left - 1), mode: "after" }),
      ...(cut && { source: one(Math.min(source.first, left - 1)) }),
    });
    flip(false);
    notify({
      text: tr(
        "{0} {1}. Choose where to paste.",
        cut ? tr("Cut") : tr("Copied"),
        count(size),
      ),
      undo: cut ? view : undefined,
    });
    focusing.current = `[data-mode="${cut && source.first < left ? "before" : "after"}"]`;
  }
  function paste() {
    if (!clip) return;
    const problem = pasteRange(target.first, target.last, mode, mirror);
    if (problem) {
      confirm(false);
      focusing.current = "#rangePaste";
      return fail(problem);
    }
    const first = mode === "after" ? target.last + 1 : target.first,
      last = first + clip.length - 1;
    // Ready to paste again beside what just arrived.
    change({
      source: { first, last, anchor: null },
      target: one(mode === "before" ? first : last),
      mode: mode === "before" ? "before" : "after",
    });
    notify({
      text:
        (mode === "replace"
          ? tr("Replaced {0} with {1}", count(replaced), clip.length)
          : tr("Pasted {0}", count(clip.length))) +
        " " +
        tr("at {0}{1}.", first + 1, clip.length > 1 ? "–" + (last + 1) : ""),
      undo: view,
    });
    focusing.current = "#rangePaste";
  }
  function place(next: PasteMode) {
    change({
      mode: next,
      target:
        next === "replace"
          ? { ...target, anchor: null }
          : one(next === "before" ? target.first : target.last),
    });
  }

  function keep() {
    confirm(false);
    focusing.current = "#rangePaste";
  }

  return (
    <div
      className="sheetForm"
      ref={panel}
      onKeyDown={(e) => {
        if (!confirming || e.key !== "Escape") return;
        // Steps back instead of closing the dialog.
        e.preventDefault();
        keep();
      }}
    >
      <SheetBar
        id="rangeHeading"
        title={tr("Copy & paste formations")}
        out={
          <Leave id="closeRange" onClick={onClose}>
            {tr("Close")}
          </Leave>
        }
      >
        {tab === "copy" ? (
          <MainAction
            type="button"
            id="rangeCopy"
            full={tr("Copy") + " " + count(size)}
            onClick={() => copy(false)}
          >
            {tr("Copy")}
          </MainAction>
        ) : (
          !confirming && (
            <MainAction
              type="button"
              id="rangePaste"
              full={
                mode === "replace"
                  ? tr("Replace {0}…", count(replaced))
                  : tr("Paste {0}", count(clip!.length))
              }
              aria-describedby="rangeImpact"
              onClick={() => {
                if (mode !== "replace") return paste();
                notify(null);
                confirm(true);
                focusing.current = "#rangeKeep";
              }}
            >
              {mode === "replace" ? tr("Replace") + "…" : tr("Paste")}
            </MainAction>
          )
        )}
      </SheetBar>
      <div className="rangePanel">
        <Segments label={tr("Step")}>
          <Button
            id="rangeCopyTab"
            aria-pressed={tab === "copy"}
            onClick={() => change({ tab: "copy" })}
          >
            {tr("Copy or cut")}
          </Button>
          <Button
            id="rangePasteTab"
            aria-pressed={tab === "paste"}
            disabled={!clip}
            title={clip ? undefined : tr("Copy or cut formations first")}
            onClick={() => change({ tab: "paste" })}
          >
            {tr("Paste")}
          </Button>
        </Segments>
        <div className="rangeChoose">
          {tab === "paste" && block && (
            <>
              <Clipboard clip={block} />
              <label className="field rows">
                <span className="name">
                  {tr("Mirror left and right")}
                  <em>{tr("Flips positions, facing, wings and paths.")}</em>
                </span>
                <input
                  id="rangeMirror"
                  className="switch"
                  type="checkbox"
                  checked={mirror}
                  onChange={(e) => {
                    change({});
                    flip(e.target.checked);
                  }}
                />
              </label>
              <Segments label={tr("Where to paste")}>
                {(["before", "after", "replace"] as const).map((value) => (
                  <Button
                    key={value}
                    data-mode={value}
                    aria-pressed={mode === value}
                    onClick={() => place(value)}
                  >
                    {tr(names[value])}
                  </Button>
                ))}
              </Segments>
            </>
          )}
          <RangeList
            key={tab}
            picked={tab === "copy" ? source : target}
            single={tab === "paste" && mode !== "replace"}
            mode={tab === "paste" ? mode : undefined}
            onPick={(picked) =>
              change(tab === "copy" ? { source: picked } : { target: picked })
            }
          />
        </div>
        <div className="rangeResult">
          <div className="rangeNotice">
            <p role="status">{notice?.text}</p>
            {notice?.undo && (
              <Button
                id="rangeUndo"
                className="soft"
                symbol="undo-2"
                onClick={() => {
                  const back = notice.undo!;
                  historyStep();
                  change(back);
                  notify({ text: tr("Undone.") });
                  focusing.current =
                    back.tab === "copy" ? "#rangeCut" : "#rangePaste";
                }}
              >
                {tr("Undo")}
              </Button>
            )}
          </div>
          {tab === "copy" ? (
            <>
              <div className="rangeImpact" id="rangeImpact" role="status">
                <p>
                  <b>{count(size)}</b>, {secs(rangeSeconds(forms, source))}
                  {tr(". Copying changes nothing yet.")}
                </p>
                {cutting ? (
                  <details>
                    <summary>{tr("What happens if you cut")}</summary>
                    <ImpactNote impact={cutting} />
                  </details>
                ) : (
                  <p id="rangeAll">
                    {tr(
                      "A routine needs at least one formation. Leave one out to cut the rest.",
                    )}
                  </p>
                )}
              </div>
              {error && (
                <p className="problem" role="alert">
                  {error}
                </p>
              )}
              <Button
                id="rangeCut"
                className="soft"
                symbol="scissors"
                disabled={all}
                aria-describedby="rangeImpact"
                onClick={() => copy(true)}
              >
                {language === "de" ? "Ausschneiden" : "Cut"}
              </Button>
            </>
          ) : (
            <>
              <div className="rangeImpact" id="rangeImpact" role="status">
                {pasting && <ImpactNote impact={pasting} />}
              </div>
              {error && (
                <p className="problem" role="alert">
                  {error}
                </p>
              )}
              {confirming && (
                <div
                  className="rangeConfirm"
                  role="group"
                  aria-labelledby="rangeQuestion"
                >
                  <p id="rangeQuestion">
                    {tr("Remove") + " "}
                    {target.first + 1} · {forms[target.first].name}
                    {replaced > 1 &&
                      " " +
                        tr(
                          "to {0} · {1}",
                          target.last + 1,
                          forms[target.last].name,
                        )}{" "}
                    {tr("and paste") + " "}
                    {count(clip!.length)}
                    {" " + tr("instead?")}
                  </p>
                  <div className="actions">
                    <Button id="rangeKeep" onClick={keep}>
                      {tr("Cancel")}
                    </Button>
                    <Button
                      id="rangeReplace"
                      className="primary"
                      onClick={paste}
                    >
                      {tr("Replace")}
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function RangeDialog({
  opener,
  onClose,
}: {
  opener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    set({ playing: false });
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      id="rangeDialog"
      ref={dialog}
      aria-labelledby="rangeHeading"
      onKeyDown={(e) => e.stopPropagation()}
      onClose={() => {
        onClose();
        opener.current?.focus();
      }}
    >
      <RangePanel onClose={() => dialog.current?.close()} />
    </dialog>
  );
}
