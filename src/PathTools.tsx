import {
  useEffect,
  useState,
  type CSSProperties,
  type KeyboardEvent as KeyPress,
  type PointerEvent,
} from "react";
import { edit, get, open, seek, set, useEditor } from "./editor";
import { inspectMove } from "./formations";
import type { Formation, Point, Routine, Stage } from "./model";
import { bendThrough, holds, setControl } from "./pathEditing";
import { pathPoint } from "./paths";
import { staysOff } from "./selection";
import { stagePoints } from "./wings";
import { TimingBar, useTiming } from "./TimingTools";
import { seconds } from "./timingEditing";
import { Button, meters } from "./shared";
import "./paths.css";

type Controls = Formation["controls"];
type Timings = Formation["timings"];
type Dancers = Routine["dancers"];
// An uncommitted curve. Keyboard adjustments have no pointer.
type Draft = {
  form: Formation;
  control: Point | null;
  pointer?: { id: number; start: Point; grab: Point; moved: boolean };
};

export function PathLayer({
  points,
  next,
  controls,
  dancers,
  chosen,
  hidden,
}: {
  points: Point[];
  next: Point[];
  controls: Controls;
  dancers: Dancers;
  chosen?: number;
  hidden?: (i: number) => boolean;
}) {
  return points.map(([x, y], i) => {
    if (hidden?.(i)) return null;
    const [a, b] = next[i],
      control = controls?.[i],
      color = dancers[i].color;
    return (
      <g
        key={i}
        className={
          chosen === undefined ? "" : chosen === i ? "chosen" : "faded"
        }
      >
        <path
          d={`M${x} ${y}${control ? `Q${control[0]} ${control[1]} ` : "L"}${a} ${b}`}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
        />
        <circle cx={a} cy={b} r=".7" fill={color} />
      </g>
    );
  });
}

export function PathBar({
  form,
  next,
  controls,
  timings,
  points,
  dancers,
  stage,
  who,
  onPick,
  onReset,
  onHide,
  onDone,
}: {
  form: Formation;
  next?: Formation;
  controls: Controls;
  timings?: Timings;
  points: Point[]; // Including wing positions.
  dancers: Dancers;
  stage: Stage;
  who: number;
  onPick: (i: number) => void;
  onReset: () => void;
  onHide: () => void;
  onDone: () => void;
}) {
  const control = controls?.[who],
    targets = next && stagePoints(next);
  let status;
  if (!next || !targets) status = "Last formation. There is no move to adjust.";
  else if (!form.travel)
    status = (
      <>
        No travel time to {next.name}.{" "}
        <Button onClick={() => open("edit")}>Set time</Button>
      </>
    );
  else if (staysOff(form, next, who))
    status = "Offstage for the whole move. Pick another dancer.";
  else if (!control && holds(points[who], targets[who]))
    status = "Stays in place. Pick another dancer.";
  else {
    const { max } = inspectMove(
      [points[who]],
      [targets[who]],
      form.travel,
      stage,
      [control ?? null],
    );
    const [start, end] = timings?.[who] ?? [0, 1],
      time = form.travel * (end - start),
      speed = max / time;
    status = (
      <>
        {!control && "Drag the handle to curve · "}
        {meters(max)} in {seconds(time)} ·{" "}
        <span className={speed > stage.speed + 1e-8 ? "warn" : ""}>
          {speed.toFixed(2)} m/s
        </span>
      </>
    );
  }
  const note = (i: number) => {
    if (next && staysOff(form, next, i)) return " (offstage)";
    const notes = [controls?.[i] && "curved", timings?.[i] && "timed"];
    const text = notes.filter(Boolean).join(", ");
    return text && ` (${text})`;
  };
  return (
    <div className="pathBar" role="group" aria-label="Path tools">
      <label
        className="pathPick"
        style={{ "--dancer": dancers[who].color } as CSSProperties}
      >
        <select
          id="pathDancer"
          aria-label="Dancer path to edit"
          value={who}
          onChange={(e) => onPick(Number(e.target.value))}
          onKeyDown={(e) => {
            // Match the ghost picker: Space opens it, left and right still
            // change formations.
            if (e.code === "Space") e.stopPropagation();
            if (e.key === "ArrowLeft" || e.key === "ArrowRight")
              e.preventDefault();
          }}
        >
          {dancers.map((d, i) => (
            <option key={i} value={i}>
              {d.name + note(i)}
            </option>
          ))}
        </select>
      </label>
      <span className="pathStatus">{status}</span>
      <Button
        id="straighten"
        title="Reset this dancer to a straight path"
        disabled={!next || !control}
        onClick={onReset}
      >
        Straighten
      </Button>
      <Button id="hidePaths" title="Hide paths" onClick={onHide}>
        Hide
      </Button>
      <Button
        className="primary"
        title="Keep paths visible and return to editing"
        onClick={onDone}
      >
        Done
      </Button>
    </div>
  );
}

const steps: Record<string, Point> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function usePathTools({
  form,
  next,
  points,
  dancers,
  stage,
  progress,
  blocked,
}: {
  form: Formation;
  next?: Formation;
  points: Point[]; // Including wing positions and a selection preview.
  dancers: Dancers;
  stage: Stage;
  progress: number; // Through the travel time.
  blocked: boolean; // The selection tools own the stage.
}) {
  const [mode, setMode] = useState(false),
    [picked, pick] = useState(0),
    [stored, setDraft] = useState<Draft | null>(null);
  const playing = useEditor((s) => s.playing),
    panel = useEditor((s) => s.panel);
  const active = mode && !blocked;
  const draft = active && !playing && stored?.form === form ? stored : null;
  const who = Math.min(picked, dancers.length - 1);
  const from = points[who],
    targets = next && stagePoints(next),
    to = targets?.[who];
  const timing = useTiming({ form, next, who, active });
  useEffect(() => {
    setDraft(null);
  }, [form, playing]);
  useEffect(() => {
    if (blocked) setMode(false);
  }, [blocked]);
  useEffect(() => {
    if (!active || panel !== null) return;
    function keys(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (draft) setDraft(null);
      else if (timing.editing) timing.cancel();
      else setMode(false);
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [active, panel, draft, timing.editing]);

  let controls = next && form.controls;
  if (draft) {
    controls = points.map((_, i) => form.controls?.[i] ?? null);
    controls[who] = draft.control;
  }
  const control = controls?.[who] ?? null;

  function commit(value: Point | null) {
    setDraft(null);
    const old = form.controls?.[who] ?? null;
    if (value?.[0] === old?.[0] && value?.[1] === old?.[1]) return;
    // Edits rewind to the start of the formation. Stay at the inspected
    // moment instead, so a close pass can be adjusted in view.
    const { time } = get();
    edit((d, i) => setControl(d.forms[i], who, value));
    seek(time);
  }
  function choose(i: number) {
    setDraft(null);
    timing.cancel();
    pick(i);
  }

  const travels =
    !!to &&
    form.travel > 0 &&
    !staysOff(form, next, who) &&
    (!!control || !!draft || !holds(from, to));
  let handle = null;
  if (active && !playing && travels) {
    const middle = pathPoint(from, to, control, 0.5);
    const at = (e: PointerEvent<HTMLButtonElement>): Point => {
      const r = e.currentTarget.parentElement!.getBoundingClientRect();
      return [
        ((e.clientX - r.left) * 100) / r.width,
        ((e.clientY - r.top) * 100) / r.height,
      ];
    };
    // Null until the pointer has clearly moved, so a tap changes nothing.
    const follow = (e: PointerEvent<HTMLButtonElement>): Draft | null => {
      const pointer = draft?.pointer;
      if (pointer?.id !== e.pointerId) return null;
      const [x, y] = pointer.start;
      if (!pointer.moved && Math.hypot(e.clientX - x, e.clientY - y) < 4)
        return null;
      const [a, b] = at(e);
      return {
        form,
        control: bendThrough(from, to, [
          a - pointer.grab[0],
          b - pointer.grab[1],
        ]),
        pointer: { ...pointer, moved: true },
      };
    };
    const release = (e: PointerEvent) => {
      if (draft?.pointer?.id === e.pointerId) setDraft(null);
    };
    const nudge = (e: KeyPress) => {
      const step = steps[e.key];
      if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      if (draft?.pointer) return;
      const size = e.shiftKey ? 5 : 1;
      setDraft({
        form,
        control: bendThrough(from, to, [
          middle[0] + step[0] * size,
          middle[1] + step[1] * size,
        ]),
      });
    };
    handle = (
      <button
        type="button"
        id="pathHandle"
        className={draft?.pointer ? "dragging" : ""}
        aria-label={`Curve ${dancers[who].name}'s path. Drag or use the arrow keys.`}
        style={
          {
            "--dancer": dancers[who].color,
            left: middle[0] + "%",
            top: middle[1] + "%",
          } as CSSProperties
        }
        onPointerDown={(e) => {
          if (draft?.pointer || e.button !== 0 || !e.isPrimary) return;
          const [x, y] = at(e);
          e.currentTarget.setPointerCapture(e.pointerId);
          setDraft({
            form,
            control,
            pointer: {
              id: e.pointerId,
              start: [e.clientX, e.clientY],
              grab: [x - middle[0], y - middle[1]],
              moved: false,
            },
          });
        }}
        onPointerMove={(e) => {
          const moved = follow(e);
          if (moved) setDraft(moved);
        }}
        onPointerUp={(e) => {
          const moved = follow(e);
          if (moved) commit(moved.control);
          else release(e);
        }}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={nudge}
        // Holding a key makes one undo step.
        onKeyUp={(e) => {
          if (steps[e.key] && draft && !draft.pointer) commit(draft.control);
        }}
        onBlur={() => {
          if (draft && !draft.pointer) commit(draft.control);
        }}
      />
    );
  }
  return {
    active,
    who,
    controls,
    timings: timing.timings,
    handle,
    pick: choose,
    // Optionally for one dancer, whether or not they have a move.
    enter: (chosen?: number) => {
      const { highlight } = get();
      const moves = (i: number) =>
        targets &&
        points[i] &&
        !staysOff(form, next, i) &&
        !holds(points[i], targets[i]);
      // Start with a dancer from the inspected warning, or keep the last one.
      const first = [...highlight, who, ...points.keys()].find(moves);
      pick(chosen ?? first ?? who);
      set({ paths: true, playing: false, highlight: [] });
      setMode(true);
    },
    toolbar: active ? (
      <div className="moveTools">
        <PathBar
          {...{ form, next, controls, points, dancers, stage, who }}
          timings={timing.timings}
          onPick={choose}
          onReset={() => commit(null)}
          onHide={() => {
            setMode(false);
            set({ paths: false });
          }}
          onDone={() => setMode(false)}
        />
        <TimingBar
          name={dancers[who].name}
          color={dancers[who].color}
          travel={form.travel}
          timing={timing.timing}
          progress={progress}
          disabled={!travels}
          resettable={!!next && !!form.timings?.[who]}
          grip={timing.grip}
          onReset={timing.reset}
        />
      </div>
    ) : null,
  };
}
