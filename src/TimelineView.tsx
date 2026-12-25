import { tr } from "./i18n";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  activeId,
  clamp,
  clock,
  edit,
  end,
  fineClock,
  get,
  seek,
  set,
  start,
  useEditor,
} from "./editor";
import { planBoundary, type BoundaryKind } from "./boundaries";
import { BoundaryHandles } from "./BoundaryHandles";
import { LoopBar } from "./LoopControls";
import { CountLayer } from "./CountLayer";
import { CueLayer } from "./CueLayer";
import { MarkerLayer } from "./MarkerLayer";
import type { Formation, Routine } from "./model";
import {
  capture,
  guardDrag,
  lostOwnCapture,
  pressOf,
  replaces,
  type Press,
} from "./pointers";
import { Button, Icon } from "./shared";
import {
  clampView,
  fitView,
  panView,
  percent,
  place,
  ticks,
  timeAt,
  visiblePeaks,
  zoomView,
  type Viewport,
} from "./timeline";
import { ToolMenu, ToolToggle } from "./ToolMenu";
import "./timeline.css";

export const palette = [
  ["#e3dbff", "#5530b3"],
  ["#c9efeb", "#166c68"],
  ["#ffe1c1", "#945015"],
  ["#fcd7e7", "#a53d71"],
  ["#dae6ff", "#365ca8"],
  ["#ded9fa", "#61469f"],
];
// Pixels a finger or mouse may drift before a tap becomes a drag.
const slop = 6;
// A second finger landing this soon after the first undoes a started scrub.
const pinchGrace = 300;
const rulerHeight = 28;
// Pixels per second a dragged boundary travels for every pixel it is held past
// the edge. Widening a fitted view covers more time, so it goes slower.
const slidePull = 10,
  widenPull = 4;
// Pixels between a dragged boundary and the playhead that make it snap.
const snapReach = 8;

/** Keeps the time that was under `from` under `to` while zooming. */
export function pinchView(
  view: Viewport,
  total: number,
  factor: number,
  from: number,
  to: number,
) {
  const { span } = zoomView(view, total, factor, from);
  return clampView({ start: timeAt(view, from) - to * span, span }, total);
}

/** The view that brings the playhead back, or null to stay put. */
export function revealView(
  view: Viewport,
  total: number,
  time: number,
  playing: boolean,
) {
  const x = place(view, time);
  if (x >= 0 && x <= (playing ? 0.92 : 1)) return null;
  // Playback turns the page. A paused jump shows both sides of the cue.
  const lead = playing ? 0.1 : 0.5;
  return clampView({ ...view, start: time - lead * view.span }, total);
}

/**
 * Keeps a playing loop in sight, so a zoomed view doesn't turn the page on
 * every round. Undefined if the view is too short for it, null to stay put.
 */
export function loopView(view: Viewport, total: number, a: number, b: number) {
  if (b - a > view.span + 1e-9) return undefined;
  if (place(view, a) >= -1e-9 && place(view, b) <= 1 + 1e-9) return null;
  return clampView({ ...view, start: (a + b - view.span) / 2 }, total);
}

/** The view for editing a boundary, with the playhead beside it if both fit. */
export function besideView(
  view: Viewport,
  total: number,
  boundary: number,
  time: number,
) {
  const x = place(view, boundary);
  if (x >= 0 && x <= 1) return null;
  const middle =
    Math.abs(boundary - time) <= 0.8 * view.span
      ? (boundary + time) / 2
      : boundary;
  return clampView({ ...view, start: middle - view.span / 2 }, total);
}

/** A formation end or travel start being moved, before it is saved. */
type Draft = {
  data: Routine;
  index: number;
  kind: BoundaryKind;
  plan: NonNullable<ReturnType<typeof planBoundary>>;
  forms: Formation[];
  total: number;
  view: Viewport | null; // Null fits the changed routine.
};

/** Slides or, when fitted, widens the view under a boundary held outside it. */
export function pullView(
  view: Viewport,
  fitted: boolean,
  pull: number, // Widths past the left (negative) or right edge.
  seconds: number,
): Viewport {
  const shift = pull * (fitted ? widenPull : slidePull) * seconds * view.span;
  return fitted
    ? { start: view.start, span: view.span + Math.max(0, shift) }
    : { start: Math.max(0, view.start + shift), span: view.span };
}

/**
 * How near the playhead a dragged boundary snaps, in seconds, or undefined to
 * leave it alone. A playhead out of view or passed while sliding never catches.
 */
export function snapWithin(
  view: Viewport,
  width: number,
  time: number,
  sliding: boolean,
) {
  const x = place(view, time);
  if (sliding || !(width > 0) || x < -1e-9 || x > 1 + 1e-9) return undefined;
  return (snapReach / width) * view.span;
}

/** How dragging a boundary behaves. */
export type Modes = {
  ripple: boolean; // Later formations shift along with an end.
  snap: boolean;
};

export function useViewport(saved: number) {
  const project = useEditor(activeId),
    track = useEditor((s) => s.track);
  // null fits the routine, including when its length changes.
  const [zoomed, setZoomed] = useState<Viewport | null>(null);
  const latest = useRef(zoomed),
    following = useRef(true),
    dragging = useRef(false);
  const [draft, setDraft] = useState<Draft | null>(null),
    drafting = useRef(draft);
  // A formation picked for its handles, or just adjusted, keeps them until the
  // playhead moves, even if its end is behind the playhead.
  const [held, hold] = useState<{ data: Routine; index: number } | null>(null);
  const [modes, setModes] = useState<Modes>({ ripple: true, snap: true }),
    mode = useRef(modes);
  const total = draft?.total ?? saved;
  const view = useMemo(
    () => draft?.view ?? (zoomed ? clampView(zoomed, total) : fitView(total)),
    [draft, zoomed, total],
  );

  // Event handlers can run several times before React renders.
  const current = useCallback(
    () => (latest.current ? clampView(latest.current, end()) : fitView(end())),
    [],
  );
  const show = useCallback(
    (next: Viewport) => {
      const old = current();
      if (next.start === old.start && next.span === old.span) return;
      latest.current = next.span < end() - 1e-6 ? next : null;
      setZoomed(latest.current);
    },
    [current],
  );
  /** Shows a view the user asked for. Following waits for the playhead. */
  const move = useCallback(
    (next: Viewport) => {
      if (drafting.current) return;
      show(next);
      following.current = !revealView(current(), end(), get().time, true);
    },
    [current, show],
  );
  const zoom = useCallback(
    (factor: number) => {
      const view = current(),
        x = place(view, get().time);
      move(zoomView(view, end(), factor, x >= 0 && x <= 1 ? x : 0.5));
    },
    [current, move],
  );
  const fit = useCallback(() => move(fitView(end())), [move]);

  const cancel = useCallback(() => {
    drafting.current = null;
    setDraft(null);
  }, []);
  /**
   * Previews a boundary at a time. While dragging, `frame` is the view and
   * `tolerance` how many seconds from the playhead it snaps.
   */
  const adjust = useCallback(
    (
      index: number,
      kind: BoundaryKind,
      target: number,
      frame?: Viewport,
      tolerance?: number,
    ) => {
      const { data, duration, time } = get(),
        { ripple, snap } = mode.current,
        plan = planBoundary(data.forms, index, kind, target, {
          ripple,
          ...(snap && tolerance !== undefined && { playhead: time, tolerance }),
        });
      if (!plan) return null;
      set({ playing: false });
      const forms = data.forms.map((f, i) =>
        i === index
          ? { ...f, duration: plan.duration, travel: plan.travel }
          : i === index + 1 && plan.nextDuration !== undefined
            ? { ...f, duration: plan.nextDuration }
            : f,
      );
      const total = Math.max(
        forms.reduce((sum, f) => sum + f.duration, 0),
        duration,
      );
      let view = frame ?? null;
      if (!view && latest.current) {
        view = clampView(drafting.current?.view ?? latest.current, total);
        view = revealView(view, total, plan.time, false) ?? view;
      }
      drafting.current = { data, index, kind, plan, forms, total, view };
      setDraft(drafting.current);
      return plan;
    },
    [],
  );
  const commit = useCallback(() => {
    const draft = drafting.current;
    if (!draft) return;
    cancel();
    const { index, plan, view, data } = draft,
      { duration, travel } = data.forms[index];
    if (plan.duration === duration && plan.travel === travel) return;
    const zoomed = latest.current;
    // Stay at the inspected moment without moving the view to it.
    const busy = dragging.current;
    dragging.current = true;
    edit((d) => {
      d.forms[index].duration = plan.duration;
      d.forms[index].travel = plan.travel;
      if (plan.nextDuration !== undefined)
        d.forms[index + 1].duration = plan.nextDuration;
    }, "playhead");
    dragging.current = busy;
    if (zoomed && view) {
      // A handle released past the edge comes to rest on it.
      const start = clamp(view.start, plan.time - view.span, plan.time);
      show(clampView({ start, span: view.span }, end()));
    }
    hold({ data: get().data, index });
  }, [cancel, show]);
  /** Gives a formation the handles without moving the playhead to it. */
  const pick = useCallback(
    (index: number) => {
      commit();
      set({ playing: false });
      const { data, time } = get();
      if (!data.forms[index]) return;
      hold({ data, index });
      const next = besideView(current(), end(), start(index + 1), time);
      if (next) move(next);
    },
    [commit, current, move],
  );
  const toggle = useCallback(
    (name: keyof Modes) => {
      // Save a change made with the keyboard the way it was previewed.
      if (!dragging.current) commit();
      mode.current = { ...mode.current, [name]: !mode.current[name] };
      setModes(mode.current);
    },
    [commit],
  );
  useEffect(() => {
    if (!draft) return;
    function keys(e: globalThis.KeyboardEvent) {
      if (e.key !== "Escape") return;
      // Escape would also leave the selection or path tools.
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, [!draft, cancel]);

  useEffect(
    () =>
      useEditor.subscribe((state, old) => {
        const draft = drafting.current;
        if (draft && (state.playing || state.data !== draft.data)) cancel();
        if (state.time !== old.time) hold(null);
        if (state.playing && !old.playing) following.current = true;
        if (state.time === old.time || dragging.current) return;
        const { time, playing, rangeLoop, loopA, loopB } = state,
          view = current();
        let next = revealView(view, end(), time, playing);
        if (
          next &&
          playing &&
          rangeLoop &&
          loopA !== null &&
          loopB !== null &&
          time >= loopA &&
          time <= loopB
        ) {
          const whole = loopView(view, end(), loopA, loopB);
          if (whole !== undefined) next = whole;
        }
        if (!next) following.current = true;
        else if (!state.playing || following.current) show(next);
      }),
    [current, show, cancel],
  );
  useLayoutEffect(() => {
    latest.current = null;
    following.current = true;
    setZoomed(null);
  }, [project, track]);
  return {
    total,
    view,
    current,
    move,
    zoom,
    fit,
    dragging,
    draft,
    drafting,
    held,
    pick,
    adjust,
    commit,
    cancel,
    modes,
    toggle,
  };
}
export type Timeline = ReturnType<typeof useViewport>;

export function ZoomControls({
  view,
  total,
  zoom,
  fit,
}: Pick<Timeline, "view" | "total" | "zoom" | "fit">) {
  const fitted = view.span >= total - 1e-6,
    closest = view.span <= Math.min(1, total);
  // aria-disabled keeps keyboard focus on a button that reaches its limit.
  return (
    <div id="zoom" role="group" aria-label={tr("Timeline zoom")}>
      <Button
        id="zoomOut"
        title={tr("Zoom timeline out")}
        aria-label={tr("Zoom timeline out")}
        aria-disabled={fitted}
        symbol="zoom-out"
        onClick={() => zoom(0.5)}
      />
      <Button
        id="zoomFit"
        title={tr("Fit whole routine")}
        aria-label={tr("Fit whole routine")}
        aria-disabled={fitted}
        symbol="move-horizontal"
        onClick={fit}
      />
      <Button
        id="zoomIn"
        title={tr("Zoom timeline in")}
        aria-label={tr("Zoom timeline in")}
        aria-disabled={closest}
        symbol="zoom-in"
        onClick={() => zoom(2)}
      />
    </div>
  );
}

const modeHints = () => ({
  ripple: [
    tr(
      "Later formations stay put. Dragging End trades time with the next one.",
    ),
    tr("Dragging End moves every later formation along."),
  ],
  snap: [
    tr("Handles move freely past the playhead."),
    tr("Handles snap to the playhead when they come close."),
  ],
});

/** Choices for the boundary handles. The button spells out what is on. */
export function BoundaryModes({
  modes,
  toggle,
}: Pick<Timeline, "modes" | "toggle">) {
  const choices = [
    {
      id: "shiftLater",
      name: "ripple",
      symbol: "list-end",
      label: tr("Move later formations along"),
      state: modes.ripple
        ? tr("Later formations move along")
        : tr("Later formations stay"),
      short: modes.ripple ? tr("Later ones move along") : tr("Later ones stay"),
    },
    {
      id: "snapPlayhead",
      name: "snap",
      symbol: "snap-playhead",
      label: tr("Snap to playhead"),
      state: modes.snap ? tr("Snaps to playhead") : tr("No snapping"),
      short: modes.snap ? tr("Snaps to playhead") : tr("No snapping"),
    },
  ] as const;
  return (
    <div id="boundaryModes">
      <ToolMenu
        id="timingOptions"
        up
        label={tr("Timing")}
        title={tr("Timing options")}
        status={choices.map(({ state }) => state).join(", ")}
        badge={choices.map(({ name, symbol, short }) => (
          <i key={name} className={modes[name] ? "" : "off"}>
            <Icon name={symbol} />
            <em>{short}</em>
          </i>
        ))}
      >
        <p>{tr("When you drag Travel or End")}</p>
        {choices.map(({ id, name, symbol, label }) => (
          <ToolToggle
            key={id}
            id={id}
            symbol={symbol}
            on={modes[name]}
            onClick={() => toggle(name)}
          >
            {label}
            <em>{modeHints()[name][Number(modes[name])]}</em>
          </ToolToggle>
        ))}
      </ToolMenu>
    </div>
  );
}

export function Ruler({ view, width }: { view: Viewport; width: number }) {
  const marks = ticks(view, width);
  const digits =
    [0, 1, 2].find((d) =>
      marks.every((t) => {
        const units = t * 10 ** d;
        return Math.abs(units - Math.round(units)) < 1e-6;
      }),
    ) ?? 2;
  let path = "";
  if (marks.length > 1) {
    const step = marks[1] - marks[0],
      minor = step / (step.toExponential()[0] === "2" ? 4 : 5),
      last = Math.floor((view.start + view.span) / minor + 1e-6);
    for (let i = Math.ceil(view.start / minor - 1e-6); i <= last; i++)
      path += `M${(place(view, i * minor) * width).toFixed(2)} 22v6`;
  }
  for (const t of marks)
    path += `M${(place(view, t) * width).toFixed(2)} 16v12`;
  return (
    <div id="ticks">
      <svg aria-hidden width={width} height={rulerHeight}>
        <path d={path} stroke="var(--tick)" />
      </svg>
      {marks.map((t) => (
        <span key={t} style={{ left: percent(place(view, t)) }}>
          {fineClock(t, digits)}
        </span>
      ))}
    </div>
  );
}

export function Blocks({
  forms,
  index,
  view,
}: {
  forms: Formation[];
  index: number;
  view: Viewport;
}) {
  let next = 0;
  return (
    <div id="blocks">
      {forms.map((f, i) => {
        // Clip at the edges so the name of a long block stays readable.
        const from = place(view, next),
          to = place(view, (next += f.duration)),
          left = Math.max(0, from),
          right = Math.min(1, to);
        if (right <= left) return null;
        // The last formation has nowhere to travel.
        const travel = i < forms.length - 1 ? f.travel : 0,
          leaves = Math.max(left, place(view, next - travel));
        return (
          <div
            key={i}
            className={[
              index === i && "current",
              from < 0 && "cutLeft",
              to > 1 + 1e-9 && "cutRight",
            ]
              .filter(Boolean)
              .join(" ")}
            style={
              {
                left: percent(left),
                width: percent(right - left),
                "--block-bg": palette[i % 6][0],
                "--block-text": palette[i % 6][1],
              } as CSSProperties
            }
          >
            {travel > 0 && leaves < right && (
              <i
                className="travel"
                style={{ left: percent((leaves - left) / (right - left)) }}
              />
            )}
            {String(i + 1).padStart(2, "0")} &nbsp; {f.name}
          </div>
        );
      })}
    </div>
  );
}

/** The A–B loop on the timeline's own scale. */
export function LoopMarks({
  a,
  b,
  active,
  view,
}: {
  a: number | null;
  b: number | null;
  active: boolean;
  view: Viewport;
}) {
  const flag = (name: "a" | "b", time: number | null) => {
    if (time === null) return null;
    const x = place(view, time);
    if (x < -1e-9 || x > 1 + 1e-9) return null;
    return (
      <b className={name} style={{ left: percent(x) }}>
        <span>{name.toUpperCase()}</span>
      </b>
    );
  };
  const left = a === null ? 0 : clamp(place(view, a), 0, 1),
    right = b === null ? 0 : clamp(place(view, b), 0, 1);
  return (
    <div id="loopMarks" aria-hidden>
      {a !== null && b !== null && right > left && (
        <div
          className={active ? "band" : "band off"}
          style={{ left: percent(left), width: percent(right - left) }}
        />
      )}
      {flag("a", a)}
      {flag("b", b)}
    </div>
  );
}

function Wave({
  view,
  width,
  hidden,
}: {
  view: Viewport;
  width: number;
  hidden: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const peaks = useEditor((s) => s.peaks),
    duration = useEditor((s) => s.duration);
  useEffect(() => {
    const canvas = ref.current,
      ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !width) return;
    const scale = devicePixelRatio || 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(36 * scale);
    ctx.scale(canvas.width / width, scale);
    ctx.fillStyle = "#9380ea";
    visiblePeaks(peaks, duration, view, width).forEach((v, x) => {
      if (v) ctx.fillRect(x, 17.5 - v * 17.5, 1, 1 + v * 35);
    });
  }, [peaks, duration, view, width]);
  return <canvas id="wave" ref={ref} hidden={hidden} />;
}

export function Playhead({
  time,
  view,
  total,
  name,
}: {
  time: number;
  view: Viewport;
  total: number;
  name: string;
}) {
  const x = place(view, time);
  return (
    <div
      id="scrubber"
      role="slider"
      tabIndex={0}
      aria-label={tr("Playhead")}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={Number(time.toFixed(1))}
      aria-valuetext={tr(
        "{0} of {1}, {2}",
        fineClock(time),
        clock(total),
        name,
      )}
      onKeyDown={nudge}
    >
      {x > -1e-9 && x < 1 + 1e-9 && (
        <div id="needle" style={{ left: percent(x) }} />
      )}
    </div>
  );
}
function LivePlayhead({ view, total }: { view: Viewport; total: number }) {
  const time = useEditor((s) => s.time),
    name = useEditor((s) => s.data.forms[s.index].name);
  return <Playhead {...{ time, view, total, name }} />;
}

/** Where an arrow, Home or End key moves the playhead, in tenths. */
export function nudged(time: number, key: string, large: boolean) {
  if (key === "Home") return 0;
  if (key === "End") return Infinity;
  const way = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[key];
  return way && Math.round((time + way * (large ? 1 : 0.1)) * 10) / 10;
}
function nudge(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const time = nudged(get().time, e.key, e.shiftKey);
  if (time === undefined) return;
  e.preventDefault();
  // Elsewhere the arrow keys step through formations.
  e.stopPropagation();
  set({ playing: false });
  seek(time);
}

type Gesture = {
  kind: "wait" | "scrub" | "pan" | "pinch" | "adjust";
  boundary?: { index: number; kind: BoundaryKind; time: number };
  pick?: number; // The formation whose handles a tap asks for.
  scrubs: boolean; // What a one-finger drag does here.
  since: number;
  time: number;
  playing: boolean;
  offset: number; // Pixels from the pointer to what it grabbed.
  pull?: number; // How far past the edge a boundary is held, in widths.
  view: Viewport;
  from: { x: number; distance: number };
};
type Contact = Press & { x: number; y: number };

export function usePointers(timeline: Timeline) {
  const { current, move, dragging, drafting, pick, adjust, commit, cancel } =
    timeline;
  const contacts = useRef(new Map<number, Contact>()),
    gesture = useRef<Gesture>(null),
    frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function measure() {
    const [a, b] = contacts.current.values();
    return b
      ? {
          x: (a.x + b.x) / 2,
          distance: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)),
        }
      : { x: a.x, distance: 0 };
  }
  function scrub(e: PointerEvent, offset: number) {
    const r = e.currentTarget.getBoundingClientRect();
    set({ playing: false });
    seek(timeAt(current(), (e.clientX - r.left + offset) / r.width));
  }
  /** Puts the grabbed boundary under the pointer. */
  function drag(g: Gesture, el: Element) {
    const { left, width } = el.getBoundingClientRect(),
      pointer = (measure().x - left) / width,
      x = pointer + g.offset / width,
      { index, kind } = g.boundary!,
      target = g.view.start + x * g.view.span,
      // A handle sits beside its line, so the pointer can get there first.
      past = Math.min(0, x, pointer) + Math.max(0, x - 1, pointer - 1),
      reach = snapWithin(g.view, width, get().time, !!g.pull && !!past),
      plan = adjust(index, kind, target, g.view, reach),
      limited = !plan || plan.snapped || Math.abs(plan.time - target) > 0.06;
    g.pull = limited ? 0 : past;
  }
  function startDrag(g: Gesture, el: Element) {
    g.kind = "adjust";
    const fitted = g.view.span >= end() - 1e-6;
    let last = performance.now();
    drag(g, el);
    function pull(now: number) {
      // Escape, undo and playback also end the draft.
      if (gesture.current !== g || g.kind !== "adjust" || !drafting.current)
        return;
      if (g.pull) {
        const seconds = Math.min(0.05, Math.max(0, now - last) / 1000);
        g.view = pullView(g.view, fitted, g.pull, seconds);
        drag(g, el);
      }
      last = now;
      frame.current = requestAnimationFrame(pull);
    }
    frame.current = requestAnimationFrame(pull);
  }
  function onPointerDown(e: PointerEvent) {
    const touch = e.pointerType !== "mouse";
    if (e.button) return;
    const held = [...contacts.current.values()];
    if (held.some((old) => replaces(e, old))) {
      // Their release never came, or they are the palm under a pencil.
      contacts.current.clear();
      gesture.current = null;
      cancel();
    } else if (held.length > 1 || held.some((old) => old.type === "pen"))
      return;
    // Finish a change made with the keyboard before starting another.
    if (!contacts.current.size) commit();
    capture(e.currentTarget, e.pointerId);
    contacts.current.set(e.pointerId, {
      ...pressOf(e),
      x: e.clientX,
      y: e.clientY,
    });
    dragging.current = true;
    const view = current(),
      from = measure(),
      old = gesture.current;
    if (contacts.current.size === 2 && old) {
      cancel();
      if (
        (old.kind === "scrub" || old.kind === "adjust") &&
        e.timeStamp - old.since < pinchGrace
      ) {
        seek(old.time);
        set({ playing: old.playing });
      }
      gesture.current = { ...old, kind: "pinch", view, from };
      return;
    }
    const r = e.currentTarget.getBoundingClientRect(),
      { time, playing, data } = get();
    const grip = (e.target as Element).closest<HTMLElement>("[data-boundary]");
    if (grip) {
      const index = Number(grip.dataset.index),
        kind = grip.dataset.boundary as BoundaryKind,
        { duration, travel } = data.forms[index];
      gesture.current = {
        kind: "wait",
        boundary: {
          index,
          kind,
          time: start(index) + duration - (kind === "travel" ? travel : 0),
        },
        scrubs: false,
        since: e.timeStamp,
        time,
        playing,
        offset: 0,
        view,
        from,
      };
      return;
    }
    const step = (e.target as Element).closest<HTMLElement>("[data-pick]");
    if (step) {
      // Handled on release, so it can still turn into a pan or a pinch.
      gesture.current = {
        kind: "wait",
        pick: Number(step.dataset.pick),
        scrubs: false,
        since: e.timeStamp,
        time,
        playing,
        offset: 0,
        view,
        from,
      };
      return;
    }
    const offset = place(view, time) * r.width - (e.clientX - r.left),
      grabbed = Math.abs(offset) <= (touch ? 22 : 7),
      scrubs =
        grabbed || e.clientY - r.top < rulerHeight || view.span >= end() - 1e-6;
    gesture.current = {
      kind: "wait",
      scrubs,
      since: e.timeStamp,
      time,
      playing,
      offset: grabbed ? offset : 0,
      view,
      from,
    };
    // A mouse can't be the start of a pinch, so it needn't wait.
    if (scrubs && !grabbed && e.pointerType === "mouse") {
      gesture.current.kind = "scrub";
      scrub(e, 0);
    }
  }
  function onPointerMove(e: PointerEvent) {
    const contact = contacts.current.get(e.pointerId),
      g = gesture.current;
    if (!contact || !g) return;
    contact.x = e.clientX;
    contact.y = e.clientY;
    const now = measure(),
      { left, width } = e.currentTarget.getBoundingClientRect();
    if (g.kind === "wait" && Math.abs(now.x - g.from.x) > slop) {
      // Start from here so the view doesn't jump by the slop.
      g.from = now;
      if (g.boundary) {
        g.offset = place(g.view, g.boundary.time) * width - (now.x - left);
        startDrag(g, e.currentTarget);
        return;
      }
      g.kind = g.scrubs ? "scrub" : "pan";
    }
    if (g.kind === "adjust") {
      if (drafting.current) drag(g, e.currentTarget);
    } else if (g.kind === "scrub") scrub(e, g.offset);
    else if (g.kind === "pan")
      move(panView(g.view, end(), ((g.from.x - now.x) / width) * g.view.span));
    else if (g.kind === "pinch")
      move(
        pinchView(
          g.view,
          end(),
          now.distance / g.from.distance,
          (g.from.x - left) / width,
          (now.x - left) / width,
        ),
      );
  }
  function release(e: PointerEvent, canceled: boolean) {
    const g = gesture.current;
    if (!contacts.current.delete(e.pointerId) || !g) return;
    if (contacts.current.size) {
      // The finger left behind keeps panning. It never seeks.
      gesture.current = { ...g, kind: "pan", view: current(), from: measure() };
      return;
    }
    gesture.current = null;
    if (g.kind === "adjust") {
      if (canceled) cancel();
      else commit();
    }
    // Tapping a handle changes nothing.
    if (g.kind === "wait" && !g.boundary && !canceled) {
      if (g.pick === undefined) scrub(e, 0);
      else pick(g.pick);
    }
    dragging.current = false;
  }
  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: PointerEvent) => release(e, false),
    onPointerCancel: (e: PointerEvent) => release(e, true),
    onLostPointerCapture: (e: PointerEvent) => {
      if (lostOwnCapture(e)) release(e, true);
    },
  };
}

export function TimelineView({ timeline }: { timeline: Timeline }) {
  const { total, view, current, move, zoom, fit, draft, held } = timeline;
  const snapped = !!draft?.plan.snapped;
  const data = useEditor((s) => s.data),
    playhead = useEditor((s) => s.index),
    silent = useEditor((s) => !s.peaks.length),
    loopA = useEditor((s) => s.loopA),
    loopB = useEditor((s) => s.loopB),
    looping = useEditor((s) => s.rangeLoop);
  const ref = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(0);
  // The formation that has the handles. Its block is outlined.
  const index = draft?.index ?? (held?.data === data ? held.index : playhead);
  const pointers = usePointers(timeline);
  const zoomed = view.span < total - 1e-6;

  useLayoutEffect(() => {
    const el = ref.current!,
      measure = () => setWidth(el.clientWidth),
      observer = new ResizeObserver(measure);
    measure();
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const el = ref.current!;
    // React listens passively, which can't stop the browser's own zoom.
    function wheel(e: WheelEvent) {
      e.preventDefault();
      const r = el.getBoundingClientRect(),
        unit = [1, 16, r.width][e.deltaMode],
        delta =
          (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) *
          unit,
        view = current();
      // Trackpad pinches arrive as a wheel with Ctrl held.
      if (e.ctrlKey || e.metaKey)
        move(
          zoomView(
            view,
            end(),
            Math.exp(-clamp(delta, -40, 40) / 100),
            (e.clientX - r.left) / r.width,
          ),
        );
      else move(panView(view, end(), (delta / r.width) * view.span));
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [current, move]);
  useEffect(() => guardDrag(ref.current), []);

  return (
    <>
      <LoopBar />
      <div
        id="timeline"
        ref={ref}
        className={[zoomed && "zoomed", snapped && "snapped"]
          .filter(Boolean)
          .join(" ")}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.key === "+" || e.key === "=") zoom(2);
          else if (e.key === "-") zoom(0.5);
          else if (e.key === "0") fit();
        }}
        {...pointers}
      >
        <Ruler view={view} width={width} />
        <MarkerLayer
          markers={data.markers}
          view={view}
          width={width}
          total={total}
        />
        <CueLayer cues={data.cues} view={view} width={width} total={total} />
        <CountLayer
          counts={data.counts}
          view={view}
          width={width}
          total={total}
        />
        <Wave view={view} width={width} hidden={silent} />
        <Blocks forms={draft?.forms ?? data.forms} index={index} view={view} />
        {zoomed && (
          <div id="viewRange">
            <i
              style={{
                left: percent(view.start / total),
                width: percent(view.span / total),
              }}
            />
            {loopA !== null && loopB !== null && (
              <i
                className="loop"
                style={{
                  left: percent(loopA / total),
                  width: percent((loopB - loopA) / total),
                }}
              />
            )}
          </div>
        )}
        <LoopMarks a={loopA} b={loopB} active={looping} view={view} />
        <LivePlayhead view={view} total={total} />
        <BoundaryHandles timeline={timeline} index={index} width={width} />
      </div>
    </>
  );
}
