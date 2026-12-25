import { tr } from "./i18n";
import { useEffect, useState, type KeyboardEvent } from "react";
import { create } from "zustand";
import { fineClock, useEditor } from "./editor";
import {
  canMarkB,
  clearRange,
  markA,
  markB,
  toggleFormationLoop,
  toggleRange,
} from "./rehearsal";
import { Button } from "./shared";
import "./loops.css";

// The row sits above the timeline, apart from the button that opens it.
const useLoopBar = create(() => ({ open: false }));
const show = (open: boolean) => useLoopBar.setState({ open });
/** Escape would also leave the selection or path tools. */
function escape(e: KeyboardEvent) {
  if (e.key !== "Escape" || !useLoopBar.getState().open) return;
  e.stopPropagation();
  show(false);
  document.getElementById("abLoop")?.focus();
}

/** Opens the loop row and shows which loop is running. */
export function LoopControls() {
  const formation = useEditor((s) => (s.loop ? s.index + 1 : 0)),
    range = useEditor((s) => s.rangeLoop),
    open = useLoopBar((s) => s.open);
  const title = range
    ? tr("A–B loop, on")
    : formation
      ? tr("Loop, repeating formation {0}", formation)
      : tr("Loop, off");
  return (
    <Button
      id="abLoop"
      title={title}
      aria-label={title}
      aria-expanded={open}
      aria-controls="loopBar"
      className={range || formation ? "running" : ""}
      symbol="repeat-2"
      onClick={() => show(!open)}
      onKeyDown={escape}
    >
      <span>{tr("Loop")}</span>
      {/* Numbered like the formation's block on the timeline. */}
      {(range || formation > 0) && (
        <b>{range ? "A–B" : String(formation).padStart(2, "0")}</b>
      )}
    </Button>
  );
}

export function loopHint(a: number | null, b: number | null, active: boolean) {
  if (a === null) return tr("Set A where the loop starts.");
  if (b === null) return tr("Play or move past A, then set B.");
  return active
    ? tr("Repeating {0} s", (b - a).toFixed(1))
    : tr("Loop off. A and B stay here.");
}

/** Repeats the current formation, or a part marked at the playhead. */
export function LoopRow({
  a,
  b,
  active,
  ready,
  formation = false,
}: {
  a: number | null;
  b: number | null;
  active: boolean;
  ready: boolean; // The playhead is far enough past A for B.
  formation?: boolean; // The current formation repeats instead.
}) {
  const [refused, refuse] = useState(false);
  useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => refuse(false), 3500);
    return () => clearTimeout(timer);
  }, [refused]);
  const complete = a !== null && b !== null;
  const mark = (name: "A" | "B", time: number | null) => {
    const allowed = name === "A" || ready,
      what = name === "A" ? "start" : "end";
    return (
      <Button
        id={"loop" + name}
        className={time === null ? "unset" : ""}
        title={tr(
          "{0} the loop {1} {2} the playhead",
          time === null ? tr("Set") : tr("Move"),
          what,
          time === null ? "at" : "to",
        )}
        aria-label={
          time === null
            ? tr("Set loop {0} at the playhead", what)
            : tr("Loop {0} {1}. Move it to the playhead", what, fineClock(time))
        }
        // Keeps keyboard focus, and a tap can explain what is missing.
        aria-disabled={!allowed}
        onClick={() => {
          refuse(!allowed);
          if (name === "A") markA();
          else if (allowed) markB();
        }}
      >
        <b>{name}</b>
        <span>{time !== null
            ? fineClock(time)
            : name === "A"
              ? tr("Set A")
              : tr("Set B")}</span>
      </Button>
    );
  };
  return (
    <div
      id="loopBar"
      role="group"
      aria-label={tr("Loop")}
      onKeyDown={escape}
    >
      <Button
        id="loop"
        title={tr("Loop current formation")}
        aria-label={tr("Loop current formation")}
        aria-pressed={formation}
        symbol="repeat-2"
        onClick={toggleFormationLoop}
      >
        <span className="full">{tr("This formation")}</span>
        <span className="short">{tr("Formation")}</span>
      </Button>
      {mark("A", a)}
      {mark("B", b)}
      <Button
        id="loopRange"
        title={active ? tr("Turn A–B loop off") : tr("Turn A–B loop on")}
        aria-label={tr("Repeat from A to B")}
        aria-pressed={active}
        aria-disabled={!complete}
        symbol="repeat-2"
        onClick={toggleRange}
      >
        <span>A–B</span>
      </Button>
      <Button
        id="loopClear"
        title={tr("Clear A and B")}
        aria-label={tr("Clear A and B")}
        aria-disabled={a === null}
        symbol="x"
        onClick={() => {
          refuse(false);
          clearRange();
        }}
      />
      <p role="status">
        {refused && a !== null
          ? tr("B has to be at least 0.1 s after A.")
          : formation && (a === null || complete)
            ? tr("Repeating this formation")
            : loopHint(a, b, active)}
      </p>
    </div>
  );
}

export function LoopBar() {
  const open = useLoopBar((s) => s.open),
    a = useEditor((s) => s.loopA),
    b = useEditor((s) => s.loopB),
    active = useEditor((s) => s.rangeLoop),
    ready = useEditor(canMarkB),
    formation = useEditor((s) => s.loop);
  return open && <LoopRow {...{ a, b, active, ready, formation }} />;
}
