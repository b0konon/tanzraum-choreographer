import { decimal, tr } from "./i18n";
import {
  useEffect,
  useState,
  type CSSProperties,
  type KeyboardEvent as KeyPress,
  type PointerEvent,
} from "react";
import { edit, get, open, seek, set, useEditor } from "./editor";
import { inspectMove } from "./formations";
import type { Formation, PathControl, Point, Routine, Stage } from "./model";
import {
  bendThrough,
  holds,
  onFloor,
  sameControl,
  setControl,
  toggleSCurve,
} from "./pathEditing";
import { isCubic, pathPoint } from "./paths";
import { staysOff } from "./selection";
import { stagePoints } from "./wings";
import { capture, guardDrag, pressOf, replaces, type Press } from "./pointers";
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
  control: PathControl | null;
  pointer?: Press & {
    which: Which;
    start: Point;
    grab: Point;
    moved: boolean;
  };
};
type Which = 0 | 1; // A path with one handle only has the first.

export function route([x, y]: Point, [a, b]: Point, control?: PathControl | null) {
  const curve = isCubic(control)
    ? `C${control[0].join(" ")} ${control[1].join(" ")} `
    : control
      ? `Q${control[0]} ${control[1]} `
      : "L";
  return `M${x} ${y}${curve}${a} ${b}`;
}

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
          d={route([x, y], next[i], control)}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
        />
        {/* A line's round cap stays round when the stage stretches. */}
        <line
          x1={a}
          y1={b}
          x2={a}
          y2={b}
          stroke={color}
          strokeWidth="11"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {/* The two handles sit beside the path, so tie each to its end. */}
        {chosen === i &&
          isCubic(control) &&
          control.map(([u, v], end) => (
            <line
              key={end}
              className="pathTether"
              x1={end ? a : x}
              y1={end ? b : y}
              x2={u}
              y2={v}
              vectorEffect="non-scaling-stroke"
            />
          ))}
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
  onSCurve,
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
  onSCurve?: () => void;
  onReset: () => void;
  onHide: () => void;
  onDone: () => void;
}) {
  const control = controls?.[who],
    targets = next && stagePoints(next),
    double = isCubic(control);
  let status,
    curvable = false;
  if (!next || !targets)
    status = tr("Last formation. There is no move to adjust.");
  else if (!form.travel)
    status = (
      <>
        {tr("No travel time to") + " "}
        {next.name}.{" "}
        <Button onClick={() => open("edit")}>{tr("Set time")}</Button>
      </>
    );
  else if (staysOff(form, next, who))
    status = tr("Offstage for the whole move. Pick another dancer.");
  else if (!control && holds(points[who], targets[who]))
    status = tr("Stays in place. Pick another dancer.");
  else {
    curvable = true;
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
        {!control && tr("Drag the handle to curve ·") + " "}
        {double && tr("Drag 1 and 2 to shape ·") + " "}
        {meters(max)}
        {" " + tr("in") + " "}
        {seconds(time)} ·{" "}
        <span className={speed > stage.speed + 1e-8 ? "warn" : ""}>
          {decimal(speed)} m/s
        </span>
      </>
    );
  }
  const note = (i: number) => {
    if (next && staysOff(form, next, i)) return " " + tr("(offstage)");
    const curve = controls?.[i];
    const notes = [
      curve && (isCubic(curve) ? tr("S-curve") : tr("curved")),
      timings?.[i] && tr("timed"),
    ];
    const text = notes.filter(Boolean).join(", ");
    return text && ` (${text})`;
  };
  return (
    <div className="pathBar" role="group" aria-label={tr("Path tools")}>
      <label
        className="pathPick"
        style={{ "--dancer": dancers[who].color } as CSSProperties}
      >
        <select
          id="pathDancer"
          aria-label={tr("Dancer path to edit")}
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
        id="sCurve"
        symbol="s-curve"
        aria-label={tr("S-curve")}
        className={double ? "active" : ""}
        title={
          double
            ? tr("Go back to one handle at the middle of the path")
            : tr("Shape this path with two handles")
        }
        aria-pressed={double}
        disabled={!curvable}
        onClick={onSCurve}
      >
        <span>{tr("S-curve")}</span>
      </Button>
      <Button
        id="straighten"
        symbol="rotate-ccw"
        aria-label={tr("Straighten")}
        title={tr("Reset this dancer to a straight path")}
        disabled={!next || !control}
        onClick={onReset}
      >
        <span>{tr("Straighten")}</span>
      </Button>
      <Button
        id="hidePaths"
        symbol="eye-off"
        aria-label={tr("Hide paths")}
        title={tr("Hide paths")}
        onClick={onHide}
      >
        <span>{tr("Hide")}</span>
      </Button>
      <Button
        className="primary"
        title={tr("Keep paths visible and return to editing")}
        symbol="check"
        aria-label={tr("Done")}
        onClick={onDone}
      >
        <span>{tr("Done")}</span>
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

  function commit(value: PathControl | null) {
    setDraft(null);
    const old = form.controls?.[who] ?? null;
    if (sameControl(value, old)) return;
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
  let handles = null;
  if (active && !playing && travels) {
    // One handle sits on the path at the halfway point. Two are the curve's
    // own control points, each pulling one half its way.
    const double = isCubic(control);
    const spots = double ? control : [pathPoint(from, to, control, 0.5)];
    const id = (which: number) => (which ? "pathHandle2" : "pathHandle");
    const place = (which: Which, point: Point): PathControl | null => {
      if (!isCubic(control)) return bendThrough(from, to, point);
      const moved = onFloor(point);
      return which ? [control[0], moved] : [moved, control[1]];
    };
    const at = (e: PointerEvent<HTMLButtonElement>): Point => {
      const r = e.currentTarget.parentElement!.getBoundingClientRect();
      return [
        ((e.clientX - r.left) * 100) / r.width,
        ((e.clientY - r.top) * 100) / r.height,
      ];
    };
    const grab = (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      if (draft?.pointer && !replaces(e, draft.pointer)) return;
      // Touch targets can overlap on a short path. Take the nearest handle,
      // not the one that happens to be on top.
      const reach = (which: number) => {
        const r = document.getElementById(id(which))!.getBoundingClientRect();
        return Math.hypot(
          e.clientX - r.left - r.width / 2,
          e.clientY - r.top - r.height / 2,
        );
      };
      const over = e.currentTarget.id === id(1) ? 1 : 0;
      const which: Which =
        double && reach(over ? 0 : 1) < reach(over) ? (over ? 0 : 1) : over;
      const [x, y] = at(e);
      capture(document.getElementById(id(which))!, e.pointerId);
      setDraft({
        form,
        control,
        pointer: {
          ...pressOf(e),
          which,
          start: [e.clientX, e.clientY],
          grab: [x - spots[which][0], y - spots[which][1]],
          moved: false,
        },
      });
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
        control: place(pointer.which, [
          a - pointer.grab[0],
          b - pointer.grab[1],
        ]),
        pointer: { ...pointer, moved: true },
      };
    };
    const release = (e: PointerEvent) => {
      if (draft?.pointer?.id === e.pointerId) setDraft(null);
    };
    const nudge = (e: KeyPress, which: Which) => {
      const step = steps[e.key];
      if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      if (draft?.pointer) return;
      const size = e.shiftKey ? 5 : 1,
        [x, y] = spots[which];
      setDraft({
        form,
        control: place(which, [x + step[0] * size, y + step[1] * size]),
      });
    };
    const name = dancers[who].name;
    handles = spots.map(([x, y], n) => {
      const which = n as Which;
      return (
        <button
          key={which}
          type="button"
          id={id(which)}
          className={
            "pathHandle" + (draft?.pointer?.which === which ? " dragging" : "")
          }
          aria-label={
            (double
              ? tr(
                  "{0} curve handle for {1}'s path.",
                  which ? tr("Second") : tr("First"),
                  name,
                )
              : tr("Curve {0}'s path.", name)) +
            " " +
            tr("Drag or use the arrow keys.")
          }
          style={
            {
              "--dancer": dancers[who].color,
              left: x + "%",
              top: y + "%",
            } as CSSProperties
          }
          ref={guardDrag}
          onPointerDown={grab}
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
          onLostPointerCapture={(e) => {
            // Grabbing the nearer handle takes the finger from this one.
            if (draft?.pointer?.which === which) release(e);
          }}
          onKeyDown={(e) => nudge(e, which)}
          // Holding a key makes one undo step.
          onKeyUp={(e) => {
            if (steps[e.key] && draft && !draft.pointer) commit(draft.control);
          }}
          onBlur={() => {
            if (draft && !draft.pointer) commit(draft.control);
          }}
        >
          {double && which + 1}
        </button>
      );
    });
  }
  return {
    active,
    who,
    controls,
    timings: timing.timings,
    handles,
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
          onSCurve={() => {
            if (to) commit(toggleSCurve(from, to, control));
          }}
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
