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

/** The formation repeat button and the one that opens the A–B row. */
export function LoopControls() {
  const loop = useEditor((s) => s.loop),
    range = useEditor((s) => s.rangeLoop),
    open = useLoopBar((s) => s.open);
  return (
    <>
      <Button
        id="abLoop"
        title={range ? "A–B loop, on" : "A–B loop"}
        aria-label={range ? "A–B loop, on" : "A–B loop"}
        aria-expanded={open}
        aria-controls="loopBar"
        className={range ? "active" : ""}
        onClick={() => show(!open)}
        onKeyDown={escape}
      >
        A–B
      </Button>
      <Button
        id="loop"
        title="Loop current formation"
        aria-pressed={loop}
        symbol="repeat-2"
        className={loop ? "active" : ""}
        onClick={toggleFormationLoop}
      />
    </>
  );
}

export function loopHint(a: number | null, b: number | null, active: boolean) {
  if (a === null) return "Set A where the loop starts.";
  if (b === null) return "Play or move past A, then set B.";
  return active
    ? `Repeating ${(b - a).toFixed(1)} s`
    : "Loop off. A and B stay here.";
}

/** Marks a section at the playhead and turns its loop on and off. */
export function LoopRow({
  a,
  b,
  active,
  ready,
}: {
  a: number | null;
  b: number | null;
  active: boolean;
  ready: boolean; // The playhead is far enough past A for B.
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
        title={`${time === null ? "Set" : "Move"} the loop ${what} ${time === null ? "at" : "to"} the playhead`}
        aria-label={
          time === null
            ? `Set loop ${what} at the playhead`
            : `Loop ${what} ${fineClock(time)}. Move it to the playhead`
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
        <span>{time === null ? "Set " + name : fineClock(time)}</span>
      </Button>
    );
  };
  return (
    <div id="loopBar" role="group" aria-label="A–B loop" onKeyDown={escape}>
      {mark("A", a)}
      {mark("B", b)}
      <Button
        id="loopRange"
        title={active ? "Turn A–B loop off" : "Turn A–B loop on"}
        aria-label="Repeat from A to B"
        aria-pressed={active}
        aria-disabled={!complete}
        symbol="repeat-2"
        onClick={toggleRange}
      >
        <span>Loop</span>
      </Button>
      <Button
        id="loopClear"
        title="Clear A and B"
        aria-label="Clear A and B"
        aria-disabled={a === null}
        symbol="x"
        onClick={() => {
          refuse(false);
          clearRange();
        }}
      />
      <p role="status">
        {refused && a !== null
          ? "B has to be at least 0.1 s after A."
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
    ready = useEditor(canMarkB);
  return open && <LoopRow {...{ a, b, active, ready }} />;
}
