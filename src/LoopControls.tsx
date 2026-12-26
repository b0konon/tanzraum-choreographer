import { useEffect, useState } from "react";
import { create } from "zustand";
import { fineClock, useEditor } from "./editor";
import { tr } from "./i18n";
import {
  canMarkB,
  clearRange,
  markA,
  markB,
  toggleFormationLoop,
  toggleRange,
} from "./rehearsal";
import { Button } from "./shared";
import { brief } from "./timeline";
import { Segments, ToolMenu } from "./ToolMenu";
import "./loops.css";

// Whether A and B were asked for, before either is set.
const useRange = create(() => ({ chosen: false }));
const choose = (chosen: boolean) => useRange.setState({ chosen });

export function loopHint(a: number | null, b: number | null, active: boolean) {
  if (a === null) return tr("Set A where the loop starts.");
  if (b === null) return tr("Play or move past A, then set B.");
  return active
    ? tr("Repeating {0} s", (b - a).toFixed(1))
    : tr("Loop off. A and B stay here.");
}

/** Repeats the current formation, or a part marked at the playhead. */
export function LoopChoices({
  a,
  b,
  active,
  ready,
  formation = false,
  chosen = false,
}: {
  a: number | null;
  b: number | null;
  active: boolean;
  ready: boolean; // The playhead is far enough past A for B.
  formation?: boolean; // The current formation repeats instead.
  chosen?: boolean; // A and B are what comes next.
}) {
  const [refused, refuse] = useState(false);
  useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => refuse(false), 3500);
    return () => clearTimeout(timer);
  }, [refused]);
  const complete = a !== null && b !== null,
    range = active || (!formation && (chosen || a !== null)),
    running = active || formation;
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
            : tr(
                "Loop {0} {1}. Move it to the playhead",
                what,
                brief(fineClock(time)),
              )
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
        <span>
          {time !== null
            ? brief(fineClock(time))
            : name === "A"
              ? tr("Set A")
              : tr("Set B")}
        </span>
      </Button>
    );
  };
  return (
    <>
      <Segments label={tr("Loop")}>
        <Button
          id="loop"
          title={tr("Loop current formation")}
          aria-label={tr("Loop current formation")}
          aria-pressed={formation}
          onClick={() => {
            choose(false);
            if (!formation) toggleFormationLoop();
          }}
        >
          {tr("Formation")}
        </Button>
        <Button
          id="loopRange"
          title={tr("Repeat from A to B")}
          aria-label={tr("Repeat from A to B")}
          aria-pressed={range}
          onClick={() => {
            choose(true);
            if (active) return;
            if (complete) toggleRange();
            else if (formation) toggleFormationLoop();
          }}
        >
          {tr("A to B")}
        </Button>
      </Segments>
      {range && (
        <div className="loopEnds">
          {mark("A", a)}
          {mark("B", b)}
        </div>
      )}
      <p role="status">
        {refused && a !== null
          ? tr("B has to be at least 0.1 s after A.")
          : formation
            ? tr("Repeating this formation")
            : range
              ? loopHint(a, b, active)
              : tr("Choose what to repeat.")}
      </p>
      {(running || (range && complete)) && (
        <Button
          id="loopToggle"
          className={running ? "danger" : ""}
          symbol={running ? "x" : "repeat-2"}
          onClick={() => {
            if (!formation) return toggleRange();
            toggleFormationLoop();
            // This button is gone then.
            document.getElementById("loop")?.focus();
          }}
        >
          <span>{running ? tr("Stop loop") : tr("Start loop")}</span>
        </Button>
      )}
      {range && a !== null && (
        <Button
          id="loopClear"
          symbol="trash-2"
          onClick={() => {
            refuse(false);
            clearRange();
            document.getElementById("loopA")?.focus();
          }}
        >
          <span>{tr("Clear A and B")}</span>
        </Button>
      )}
    </>
  );
}

/** Stays open during playback, since that is what leads from A to B. */
export function LoopControls() {
  const a = useEditor((s) => s.loopA),
    b = useEditor((s) => s.loopB),
    active = useEditor((s) => s.rangeLoop),
    ready = useEditor(canMarkB),
    formation = useEditor((s) => s.loop),
    index = useEditor((s) => s.index),
    chosen = useRange((s) => s.chosen);
  return (
    <ToolMenu
      id="abLoop"
      up
      stay="footer"
      className={active || formation ? "running" : ""}
      symbol="repeat-2"
      label={tr("Loop")}
      title={
        active
          ? tr("A–B loop, on")
          : formation
            ? tr("Loop, repeating formation {0}", index + 1)
            : tr("Loop, off")
      }
      badge={active ? "A–B" : undefined}
      status=""
    >
      <LoopChoices {...{ a, b, active, ready, formation, chosen }} />
    </ToolMenu>
  );
}
