import { tr } from "./i18n";
import {
  useEffect,
  useState,
  type ComponentProps,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { edit, get, seek, set, useEditor } from "./editor";
import type { Formation, MoveTiming } from "./model";
import { setTiming } from "./timing";
import { adjustTiming, seconds, timingStep } from "./timingEditing";
import { capture, guardDrag, pressOf, replaces, type Press } from "./pointers";
import { Button } from "./shared";
import "./timing.css";

type Edge = 0 | 1;
type GripProps = ComponentProps<"button">;
// An uncommitted change. Keyboard adjustments have no pointer.
type Draft = {
  form: Formation;
  who: number;
  timing: MoveTiming | null;
  pointer?: Press & { edge: Edge; x: number; from: number; moved: boolean };
};

export function TimingBar({
  name,
  color,
  travel,
  timing,
  progress,
  disabled,
  resettable,
  grip,
  onReset,
}: {
  name: string;
  color: string;
  travel: number;
  timing: MoveTiming | null;
  progress: number; // Through the whole travel time.
  disabled: boolean; // This dancer has no move to time.
  resettable: boolean;
  grip?: (edge: Edge) => GripProps;
  onReset: () => void;
}) {
  const range = timing ?? [0, 1];
  const label = (edge: Edge) => (
    <span className="timingValue">
      {edge ? tr("Arrives") : tr("Leaves")}
      <b>{disabled ? "–" : seconds(range[edge] * travel)}</b>
    </span>
  );
  const handle = (edge: Edge) => (
    <button
      ref={guardDrag}
      type="button"
      role="slider"
      id={edge ? "timingEnd" : "timingStart"}
      className="timingGrip"
      aria-label={
        edge ? tr("When {0} arrives", name) : tr("When {0} starts moving", name)
      }
      aria-valuemin={0}
      aria-valuemax={travel}
      aria-valuenow={Number((range[edge] * travel).toFixed(2))}
      aria-valuetext={tr(
        "{0} into {1} of travel",
        seconds(range[edge] * travel),
        seconds(travel),
      )}
      disabled={disabled}
      style={{ left: range[edge] * 100 + "%" }}
      {...grip?.(edge)}
    />
  );
  return (
    <div
      className="timingBar"
      role="group"
      aria-label={tr("{0}'s timing", name)}
      style={{ "--dancer": color } as CSSProperties}
    >
      {label(0)}
      <div className={"timingTrack" + (disabled ? " off" : "")}>
        <div className="timingScale">
          <div
            className="timingSpan"
            style={{
              left: range[0] * 100 + "%",
              width: (range[1] - range[0]) * 100 + "%",
            }}
          />
          {!disabled && progress > 0 && (
            <div className="timingNow" style={{ left: progress * 100 + "%" }} />
          )}
          {handle(0)}
          {handle(1)}
        </div>
      </div>
      {label(1)}
      <Button
        id="fullTravel"
        symbol="rotate-ccw"
        title={tr("Move for the full travel time")}
        aria-label={tr("Reset to full travel")}
        disabled={!resettable}
        onClick={onReset}
      >
        <span>{tr("Full travel")}</span>
      </Button>
    </div>
  );
}

const nudges: Record<string, number> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
  Home: -Infinity,
  End: Infinity,
};

// Adjusts when one dancer moves within the formation's travel time.
export function useTiming({
  form,
  next,
  who,
  active,
}: {
  form: Formation;
  next?: Formation;
  who: number;
  active: boolean;
}) {
  const [stored, setDraft] = useState<Draft | null>(null);
  const playing = useEditor((s) => s.playing);
  const draft =
    active && !playing && stored?.form === form && stored.who === who
      ? stored
      : null;
  useEffect(() => {
    setDraft(null);
  }, [form]);
  useEffect(() => {
    if (playing) setDraft(null);
  }, [playing]);

  let timings = next && form.timings;
  if (draft) {
    timings = form.points.map((_, i) => form.timings?.[i] ?? null);
    timings[who] = draft.timing;
  }
  const { travel } = form;
  const saved = form.timings?.[who] ?? null;
  const timing = timings?.[who] ?? null;

  function commit(value: MoveTiming | null) {
    setDraft(null);
    if (value?.[0] === saved?.[0] && value?.[1] === saved?.[1]) return;
    // Stay at the inspected moment, as path edits do.
    const { time } = get();
    edit((d, i) => setTiming(d.forms[i], [who], value));
    seek(time);
  }
  function grip(edge: Edge): GripProps {
    // Null until the pointer has clearly moved, so a tap changes nothing.
    const follow = (e: PointerEvent<HTMLButtonElement>): Draft | null => {
      const pointer = draft?.pointer;
      if (pointer?.id !== e.pointerId) return null;
      const shift = e.clientX - pointer.x;
      if (!pointer.moved && Math.abs(shift) < 4) return null;
      const { width } = e.currentTarget.parentElement!.getBoundingClientRect();
      const target = pointer.from + (shift * travel) / width;
      return {
        form,
        who,
        timing: adjustTiming(saved, pointer.edge, target, travel),
        pointer: { ...pointer, moved: true },
      };
    };
    const release = (e: PointerEvent) => {
      if (draft?.pointer?.id === e.pointerId) setDraft(null);
    };
    const current = (timing ?? [0, 1])[edge] * travel;
    return {
      onPointerDown: (e) => {
        if (e.button !== 0) return;
        if (draft?.pointer && !replaces(e, draft.pointer)) return;
        capture(e.currentTarget, e.pointerId);
        set({ playing: false });
        setDraft({
          form,
          who,
          timing: saved,
          pointer: {
            ...pressOf(e),
            edge,
            x: e.clientX,
            from: (saved ?? [0, 1])[edge] * travel,
            moved: false,
          },
        });
      },
      onPointerMove: (e) => {
        const moved = follow(e);
        if (moved) setDraft(moved);
      },
      onPointerUp: (e) => {
        const moved = follow(e);
        if (moved) commit(moved.timing);
        else release(e);
      },
      onPointerCancel: release,
      onLostPointerCapture: release,
      onKeyDown: (e) => {
        const step = nudges[e.key];
        if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        e.stopPropagation();
        if (draft?.pointer) return;
        set({ playing: false });
        const target = Number.isFinite(step)
          ? current + step * (e.shiftKey ? 5 : 1) * timingStep(travel)
          : step < 0
            ? 0
            : travel;
        setDraft({
          form,
          who,
          timing: adjustTiming(timing, edge, target, travel),
        });
      },
      // Holding a key makes one undo step.
      onKeyUp: (e) => {
        if (nudges[e.key] && draft && !draft.pointer) commit(draft.timing);
      },
      onBlur: () => {
        if (draft && !draft.pointer) commit(draft.timing);
      },
    };
  }
  return {
    timings,
    timing,
    grip,
    editing: !!draft,
    cancel: () => setDraft(null),
    reset: () => commit(null),
  };
}
