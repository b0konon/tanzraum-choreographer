import { tr } from "./i18n";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { flushSync } from "react-dom";
import {
  activeId,
  clamp,
  clock,
  edit,
  end,
  fineClock,
  get,
  seek,
  select,
  set,
  start,
  useEditor,
} from "./editor";
import { planBoundary, type BoundaryKind } from "./boundaries";
import { BoundaryHandles } from "./BoundaryHandles";
import { AddTile, Blocks } from "./FormationBlocks";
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
  brief,
  clampView,
  fitView,
  openingView,
  panView,
  percent,
  place,
  ticks,
  timeAt,
  visiblePeaks,
  whole,
  zoomView,
  type Viewport,
} from "./timeline";
import { ToolMenu, ToolToggle } from "./ToolMenu";
import "./timeline.css";

// Pixels a finger or mouse may drift before a tap becomes a drag.
const slop = 6;
// A second finger landing this soon after the first undoes a started scrub.
const pinchGrace = 300;
const rulerHeight = 28;
// How far beside a handle's bar a tap still means the handle.
const barReach = 14;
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

/** What most formations last, in seconds. */
const typicalLength = ({ forms }: Routine) =>
  forms.map((f) => f.duration).sort((a, b) => a - b)[forms.length >> 1];

export function useViewport(saved: number) {
  const project = useEditor(activeId),
    track = useEditor((s) => s.track),
    typical = useEditor((s) => typicalLength(s.data));
  // Null until the view first changes.
  const [zoomed, setZoomed] = useState<Viewport | null>(null);
  const [width, setWidth] = useState(0),
    size = useRef(width);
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
    () =>
      draft
        ? (draft.view ?? fitView(total))
        : zoomed
          ? clampView(zoomed, total)
          : openingView(total, typical, width),
    [draft, zoomed, total, typical, width],
  );

  // Event handlers can run several times before React renders.
  const current = useCallback(
    () =>
      latest.current
        ? clampView(latest.current, end())
        : openingView(end(), typicalLength(get().data), size.current),
    [],
  );
  const fitted = useCallback(() => current().span >= end() - 1e-6, [current]);
  const show = useCallback(
    (next: Viewport) => {
      const old = current();
      if (next.start === old.start && next.span === old.span) return;
      latest.current = next.span < end() - 1e-6 ? next : whole;
      setZoomed(latest.current);
    },
    [current],
  );
  /** Keeps the playhead in view when the timeline gets another width. */
  const resize = useCallback(
    (width: number) => {
      if (!width) return; // It is hidden.
      size.current = width;
      setWidth(width);
      const next = revealView(current(), end(), get().time, false);
      if (next) show(next);
    },
    [current, show],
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
      if (!view && !fitted()) {
        view = clampView(drafting.current?.view ?? current(), total);
        view = revealView(view, total, plan.time, false) ?? view;
      }
      drafting.current = { data, index, kind, plan, forms, total, view };
      setDraft(drafting.current);
      return plan;
    },
    [current, fitted],
  );
  const commit = useCallback(() => {
    const draft = drafting.current;
    if (!draft) return;
    cancel();
    const { index, plan, view, data } = draft,
      { duration, travel } = data.forms[index];
    if (plan.duration === duration && plan.travel === travel) return;
    const zoomed = !fitted();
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
  }, [cancel, fitted, show]);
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
    width,
    resize,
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

type Zoom = Pick<Timeline, "view" | "total" | "zoom">;
const isFitted = ({ view, total }: Pick<Timeline, "view" | "total">) =>
  view.span >= total - 1e-6;

/** Zooming without two fingers. aria-disabled keeps the focus at a limit. */
export function ZoomControls({ view, total, zoom }: Zoom) {
  return (
    <div id="zoom" className="row" role="group" aria-label={tr("Timeline zoom")}>
      <span>{tr("Timeline zoom")}</span>
      <Button
        id="zoomOut"
        title={tr("Zoom timeline out")}
        aria-label={tr("Zoom timeline out")}
        aria-disabled={isFitted({ view, total })}
        symbol="zoom-out"
        onClick={() => zoom(0.5)}
      />
      <Button
        id="zoomIn"
        title={tr("Zoom timeline in")}
        aria-label={tr("Zoom timeline in")}
        aria-disabled={view.span <= Math.min(1, total)}
        symbol="zoom-in"
        onClick={() => zoom(2)}
      />
    </div>
  );
}

const modeHints = () => ({
  ripple: [
    tr("The next formation gets longer or shorter instead."),
    tr("When you drag the end of a formation"),
  ],
  snap: [
    tr("Handles move freely past the playhead."),
    tr("Handles snap to the playhead when they come close."),
  ],
});

/** The formation that has the handles. */
function useHandled({ draft, held }: Pick<Timeline, "draft" | "held">) {
  const data = useEditor((s) => s.data),
    playhead = useEditor((s) => s.index);
  return draft?.index ?? (held?.data === data ? held.index : playhead);
}

/**
 * Hands the handles to a neighbor. The playhead stays, so that the end of the
 * formation before it can still snap to it.
 */
function HandleSteps({
  timeline,
  close,
}: {
  timeline: Timeline;
  close: () => void;
}) {
  const forms = useEditor((s) => s.data.forms),
    index = useHandled(timeline);
  if (forms.length < 2) return null;
  const step = (way: -1 | 1) => {
    const f = forms[index + way],
      name = f && tr("Show handles for {0}", f.name);
    return (
      <Button
        id={way < 0 ? "handlesBefore" : "handlesAfter"}
        disabled={!f}
        title={name}
        aria-label={name}
        onClick={() => {
          close();
          flushSync(() => timeline.pick(index + way));
          // Which also reads them out.
          document.getElementById("formationEnd")?.focus();
        }}
      >
        {way < 0 && <Icon name="chevron-left" />}
        <span>{f?.name ?? "–"}</span>
        {way > 0 && <Icon name="chevron-right" />}
      </Button>
    );
  };
  return (
    <div className="handleSteps">
      <p>{tr("Change another formation, without moving the playhead")}</p>
      {step(-1)}
      {step(1)}
    </div>
  );
}

const modeState = ({ ripple, snap }: Modes) =>
  [
    ripple ? tr("Later formations move along") : tr("Later formations stay"),
    snap ? tr("Snaps to playhead") : tr("No snapping"),
  ].join(", ");

/** What the timeline's handles do, and what they can't do by dragging. */
export function TimingChoices({
  timeline,
  close,
}: {
  timeline: Timeline;
  close: () => void;
}) {
  const { modes, toggle } = timeline;
  return (
    <>
      {(
        [
          [
            "shiftLater",
            "ripple",
            "list-end",
            tr("Later formations move along"),
          ],
          ["snapPlayhead", "snap", "snap-playhead", tr("Snap to playhead")],
        ] as const
      ).map(([id, name, symbol, label]) => (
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
      <HandleSteps {...{ timeline, close }} />
      <ZoomControls {...timeline} />
    </>
  );
}

export function TimingMenu({ timeline }: { timeline: Timeline }) {
  const { modes } = timeline;
  return (
    <ToolMenu
      id="timingOptions"
      up
      symbol="timer"
      label={tr("Timing")}
      title={tr("Timing options")}
      status={modeState(modes)}
      active={!modes.ripple || !modes.snap}
    >
      {(close) => <TimingChoices {...{ timeline, close }} />}
    </ToolMenu>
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
  const labels = marks
    .map((t) => ({ t, x: place(view, t), text: brief(fineClock(t, digits)) }))
    // About as wide as it gets. None is cut off at the end.
    .filter(({ x, text }) => (1 - x) * width >= text.length * 7.5);
  return (
    <div id="ticks">
      {labels.map(({ t, x, text }) => (
        <span key={t} style={{ left: percent(x) }}>
          {text}
        </span>
      ))}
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

const waveHeight = 24;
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
    canvas.height = Math.round(waveHeight * scale);
    ctx.scale(canvas.width / width, scale);
    ctx.fillStyle = "#a0a0aa"; // Quiet in both themes.
    const middle = (waveHeight - 1) / 2;
    visiblePeaks(peaks, duration, view, width).forEach((v, x) => {
      if (v) ctx.fillRect(x, middle - v * middle, 1, 1 + 2 * v * middle);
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
        brief(fineClock(time)),
        brief(clock(total)),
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
  grip?: Element;
  block?: number; // The formation it started on, which a tap selects.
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
  const { current, move, dragging, drafting, adjust, commit, cancel } =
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
  /**
   * Tapping a handle changes nothing. But its area reaches over the formation
   * next to it, and a tap further out means that one.
   */
  function selectBeside(g: Gesture, e: PointerEvent) {
    const bar = g.grip!.querySelector("i")!.getBoundingClientRect(),
      r = e.currentTarget.getBoundingClientRect();
    if (Math.abs(e.clientX - bar.x - bar.width / 2) <= barReach) return;
    const { forms } = get().data,
      time = timeAt(current(), (e.clientX - r.left) / r.width);
    let i = 0;
    for (let ends = forms[0].duration; time >= ends && forms[i + 1]; )
      ends += forms[++i].duration;
    if (i !== g.boundary!.index) select(i);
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
    const target = e.target as Element,
      grip = target.closest<HTMLElement>("[data-boundary]"),
      block = target.closest<HTMLElement>("[data-block]")?.dataset.block;
    if (grip) {
      const index = Number(grip.dataset.index),
        kind = grip.dataset.boundary as BoundaryKind,
        { duration, travel } = data.forms[index];
      gesture.current = {
        kind: "wait",
        grip,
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
    const offset = place(view, time) * r.width - (e.clientX - r.left),
      grabbed = Math.abs(offset) <= (touch ? 22 : 7),
      scrubs =
        grabbed || e.clientY - r.top < rulerHeight || view.span >= end() - 1e-6;
    gesture.current = {
      kind: "wait",
      block: block === undefined ? undefined : Number(block),
      scrubs,
      since: e.timeStamp,
      time,
      playing,
      offset: grabbed ? offset : 0,
      view,
      from,
    };
    // A mouse can't be the start of a pinch, so it needn't wait.
    if (scrubs && !grabbed && !block && e.pointerType === "mouse") {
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
    if (g.kind === "wait" && !canceled) {
      if (g.grip) selectBeside(g, e);
      else if (g.block !== undefined) select(g.block);
      else scrub(e, 0);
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
  const { total, view, width, resize, current, move, zoom, fit, draft } =
    timeline;
  const snapped = !!draft?.plan.snapped;
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    silent = useEditor((s) => !s.peaks.length),
    loopA = useEditor((s) => s.loopA),
    loopB = useEditor((s) => s.loopB),
    looping = useEditor((s) => s.rangeLoop);
  const ref = useRef<HTMLDivElement>(null),
    [height, setHeight] = useState(0);
  const held = useHandled(timeline);
  const pointers = usePointers(timeline);
  const fitted = isFitted(timeline);

  useLayoutEffect(() => {
    const el = ref.current!,
      blocks = el.querySelector("#blocks")!;
    function measure() {
      resize(el.clientWidth);
      if (blocks.clientHeight) setHeight(blocks.clientHeight);
    }
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(el);
    observer.observe(blocks);
    return () => observer.disconnect();
  }, [resize]);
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
    <div className="tracks">
      <div
        id="timeline"
        ref={ref}
        className={[!fitted && "zoomed", snapped && "snapped"]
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
        <Wave view={view} width={width} hidden={silent} />
        <CountLayer
          counts={data.counts}
          view={view}
          width={width}
          total={total}
        />
        <Blocks
          data={data}
          forms={draft?.forms ?? data.forms}
          index={index}
          held={held}
          view={view}
          width={width}
          height={height}
          onReveal={(time) => {
            const next = revealView(current(), end(), time, false);
            if (next) move(next);
          }}
        />
        {!fitted && (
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
        <BoundaryHandles timeline={timeline} index={held} width={width} />
      </div>
      <div className="trackSide">
        <Button
          id="zoomFit"
          title={tr("Fit whole routine")}
          aria-label={tr("Fit whole routine")}
          aria-disabled={fitted}
          symbol="move-horizontal"
          onClick={fit}
        />
        <AddTile />
      </div>
    </div>
  );
}
