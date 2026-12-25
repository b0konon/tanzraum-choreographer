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
  end,
  get,
  seek,
  set,
  useEditor,
} from "./editor";
import type { Formation } from "./model";
import { Button } from "./shared";
import {
  clampView,
  fitView,
  panView,
  ticks,
  timeAt,
  visiblePeaks,
  zoomView,
  type Viewport,
} from "./timeline";
import "./timeline.css";

const palette = [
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

export function fineClock(time: number, digits = 1) {
  const scale = 10 ** digits,
    units = Math.floor(time * scale + 1e-6),
    fraction = String(units % scale).padStart(digits, "0");
  return clock(Math.floor(units / scale)) + (digits ? "." + fraction : "");
}
const place = (view: Viewport, time: number) =>
  view.span ? (time - view.start) / view.span : 0;
const percent = (x: number) => 100 * x + "%";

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

export function useViewport(total: number) {
  const project = useEditor(activeId),
    track = useEditor((s) => s.track);
  // null fits the routine, including when its length changes.
  const [zoomed, setZoomed] = useState<Viewport | null>(null);
  const latest = useRef(zoomed),
    following = useRef(true),
    dragging = useRef(false);
  const view = useMemo(
    () => (zoomed ? clampView(zoomed, total) : fitView(total)),
    [zoomed, total],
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

  useEffect(
    () =>
      useEditor.subscribe((state, old) => {
        if (state.playing && !old.playing) following.current = true;
        if (state.time === old.time || dragging.current) return;
        const next = revealView(current(), end(), state.time, state.playing);
        if (!next) following.current = true;
        else if (!state.playing || following.current) show(next);
      }),
    [current, show],
  );
  useLayoutEffect(() => {
    latest.current = null;
    following.current = true;
    setZoomed(null);
  }, [project, track]);
  return { total, view, current, move, zoom, fit, dragging };
}
type Timeline = ReturnType<typeof useViewport>;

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
    <div id="zoom" role="group" aria-label="Timeline zoom">
      <Button
        id="zoomOut"
        title="Zoom timeline out"
        aria-label="Zoom timeline out"
        aria-disabled={fitted}
        symbol="zoom-out"
        onClick={() => zoom(0.5)}
      />
      <Button
        id="zoomFit"
        title="Fit whole routine"
        aria-label="Fit whole routine"
        aria-disabled={fitted}
        symbol="move-horizontal"
        onClick={fit}
      />
      <Button
        id="zoomIn"
        title="Zoom timeline in"
        aria-label="Zoom timeline in"
        aria-disabled={closest}
        symbol="zoom-in"
        onClick={() => zoom(2)}
      />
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
            {String(i + 1).padStart(2, "0")} &nbsp; {f.name}
          </div>
        );
      })}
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
      aria-label="Playhead"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={Number(time.toFixed(1))}
      aria-valuetext={`${fineClock(time)} of ${clock(total)}, ${name}`}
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
  kind: "wait" | "scrub" | "pan" | "pinch";
  scrubs: boolean; // What a one-finger drag does here.
  since: number;
  time: number;
  playing: boolean;
  offset: number; // Pixels from the pointer to a grabbed playhead.
  view: Viewport;
  from: { x: number; distance: number };
};
type Contact = { x: number; y: number };

function usePointers({ current, move, dragging }: Timeline) {
  const contacts = useRef(new Map<number, Contact>()),
    gesture = useRef<Gesture>(null);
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
  function onPointerDown(e: PointerEvent) {
    const touch = e.pointerType === "touch";
    if (e.button || contacts.current.size > 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    contacts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragging.current = true;
    const view = current(),
      from = measure(),
      old = gesture.current;
    if (contacts.current.size === 2 && old) {
      if (old.kind === "scrub" && e.timeStamp - old.since < pinchGrace) {
        seek(old.time);
        set({ playing: old.playing });
      }
      gesture.current = { ...old, kind: "pinch", view, from };
      return;
    }
    const r = e.currentTarget.getBoundingClientRect(),
      { time, playing } = get(),
      offset = place(view, time) * r.width - (e.clientX - r.left),
      grabbed = Math.abs(offset) <= (touch ? 22 : 7),
      scrubs =
        grabbed ||
        e.clientY - r.top < rulerHeight ||
        view.span >= end() - 1e-6;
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
      g.kind = g.scrubs ? "scrub" : "pan";
      // Start from here so the view doesn't jump by the slop.
      g.from = now;
    }
    if (g.kind === "scrub") scrub(e, g.offset);
    else if (g.kind === "pan")
      move(
        panView(g.view, end(), ((g.from.x - now.x) / width) * g.view.span),
      );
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
    if (g.kind === "wait" && !canceled) scrub(e, 0);
    dragging.current = false;
  }
  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: PointerEvent) => release(e, false),
    onPointerCancel: (e: PointerEvent) => release(e, true),
    onLostPointerCapture: (e: PointerEvent) => release(e, true),
  };
}

export function TimelineView({ timeline }: { timeline: Timeline }) {
  const { total, view, current, move, zoom, fit } = timeline;
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    silent = useEditor((s) => !s.peaks.length);
  const ref = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(0);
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

  return (
    <div
      id="timeline"
      ref={ref}
      className={zoomed ? "zoomed" : ""}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === "+" || e.key === "=") zoom(2);
        else if (e.key === "-") zoom(0.5);
        else if (e.key === "0") fit();
      }}
      {...pointers}
    >
      <Ruler view={view} width={width} />
      <Wave view={view} width={width} hidden={silent} />
      <Blocks forms={data.forms} index={index} view={view} />
      {zoomed && (
        <div id="viewRange">
          <i
            style={{
              left: percent(view.start / total),
              width: percent(view.span / total),
            }}
          />
        </div>
      )}
      <LivePlayhead view={view} total={total} />
    </div>
  );
}
