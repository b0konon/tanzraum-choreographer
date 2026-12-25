import { tr } from "./i18n";
import type { ComponentProps, CSSProperties } from "react";
import { flushSync } from "react-dom";
import { planBoundary, type BoundaryKind } from "./boundaries";
import { clamp, end, fineClock, get, start, useEditor } from "./editor";
import type { Formation } from "./model";
import { percent, place, type Viewport } from "./timeline";
import { seconds } from "./timingEditing";
import { nudged, palette, revealView, type Timeline } from "./TimelineView";
import { Icon } from "./shared";
import "./boundaries.css";

// Wide enough for a finger. Matches the width in boundaries.css.
export const gripWidth = 56;
// The buttons at either end that hand the handles to a neighbor.
const stepWidth = 44;

/** Snapped cues can fall between tenths, so those show their hundredths. */
export function cueClock(time: number) {
  const hundredths = Math.round(time * 100);
  return fineClock(hundredths / 100, hundredths % 10 ? 2 : 1);
}

/**
 * Left edges of the two handles, in pixels. Travel hangs to the left of its
 * line and the end to the right, so they stay apart even without travel time.
 * `before` and `after` are pixels to keep free at the edges.
 */
export function gripPlaces(
  width: number,
  ends: number,
  travel?: number,
  before = 0,
  after = 0,
) {
  const last = width - after - gripWidth;
  if (travel === undefined) return { end: clamp(ends, before, last) };
  // Out of view, a handle takes no room from the other one.
  const paired = ends >= 0 && ends <= width && travel >= 0 && travel <= width;
  const left = clamp(
    travel - gripWidth,
    before,
    paired ? last - gripWidth : last,
  );
  return {
    travel: left,
    end: clamp(ends, paired ? left + gripWidth : before, last),
  };
}

type GripProps = ComponentProps<"button">;
export function Handles({
  forms,
  index,
  view,
  width,
  dragged,
  ripple = true,
  snapped = false,
  grip,
  pick,
}: {
  forms: Formation[];
  index: number;
  view: Viewport;
  width: number;
  dragged?: BoundaryKind;
  ripple?: boolean;
  snapped?: boolean; // The dragged boundary sits on the playhead.
  grip?: (kind: BoundaryKind, time: number) => GripProps;
  pick?: (index: number) => void; // Without a pointer. Those use data-pick.
}) {
  const f = forms[index],
    next = forms[index + 1],
    from = forms.slice(0, index).reduce((sum, f) => sum + f.duration, 0),
    ends = from + f.duration,
    leaves = ends - f.travel;
  const lefts = gripPlaces(
    width,
    place(view, ends) * width,
    next && place(view, leaves) * width,
    index > 0 ? stepWidth : 0,
    next ? stepWidth : 0,
  );
  // At the right edge the end handle has to sit on the left of its line.
  const flipped = lefts.end + gripWidth / 2 < place(view, ends) * width;
  const visible = (time: number) => {
    const x = place(view, time);
    return x > -1e-9 && x < 1 + 1e-9;
  };
  // How far a boundary can go. The target is out of reach on purpose.
  const limit = (kind: BoundaryKind, way: -1 | 1) =>
    Number(
      (
        planBoundary(forms, index, kind, way * 1e9, { ripple })?.time ?? ends
      ).toFixed(2),
    );
  const spansOf = (i: number) => {
    const { duration, travel } = forms[i];
    return i < forms.length - 1
      ? tr("{0} hold, {1} travel", seconds(duration - travel), seconds(travel))
      : tr("{0} hold", seconds(duration));
  };
  const spans = spansOf(index),
    traded = next && !ripple && spansOf(index + 1);
  const handle = (kind: BoundaryKind) => {
    const time = kind === "end" ? ends : leaves,
      shown = visible(time) || dragged === kind;
    return (
      <button
        type="button"
        role="slider"
        id={kind === "end" ? "formationEnd" : "travelStart"}
        className={
          "edgeGrip" +
          (shown ? "" : " away") +
          (kind === "end" && flipped ? " flipped" : "") +
          (snapped && dragged === kind ? " caught" : "")
        }
        data-boundary={kind}
        data-index={index}
        title={
          kind === "end"
            ? tr("Drag to change when this formation ends")
            : tr("Drag to change when travel starts")
        }
        aria-label={
          kind === "end"
            ? tr("When {0} ends", f.name)
            : tr("When travel to {0} starts", next.name)
        }
        aria-valuemin={limit(kind, -1)}
        aria-valuemax={limit(kind, 1)}
        aria-valuenow={Number(time.toFixed(2))}
        aria-valuetext={
          `${cueClock(time)}, ${spans}` +
          (kind === "end" && traded ? `. ${next.name}: ${traded}` : "")
        }
        style={{ left: lefts[kind] }}
        {...grip?.(kind, time)}
      >
        {kind === "end" ? tr("End") : tr("Travel")}
      </button>
    );
  };
  const step = (way: -1 | 1) => {
    const i = index + way,
      name = tr("Show handles for {0}", forms[i].name),
      [background, text] = palette[i % palette.length];
    return (
      <button
        type="button"
        id={way < 0 ? "handlesBefore" : "handlesAfter"}
        className="edgeStep"
        data-pick={i}
        title={name}
        aria-label={name}
        style={
          { "--block-bg": background, "--block-text": text } as CSSProperties
        }
        // The timeline handles pointers, so this leaves their clicks alone.
        // Assistive tools click without a count.
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (!e.repeat) pick?.(i);
        }}
        onClick={(e) => {
          if (!e.detail) pick?.(i);
        }}
      >
        {way < 0 && <Icon name="chevron-left" />}
        {String(i + 1).padStart(2, "0")}
        {way > 0 && <Icon name="chevron-right" />}
      </button>
    );
  };
  const at = dragged === "travel" ? leaves : ends;
  return (
    <div id="edges">
      {next && visible(leaves) && (
        <i className="stem" style={{ left: percent(place(view, leaves)) }} />
      )}
      {visible(ends) && (
        <i className="stem" style={{ left: percent(place(view, ends)) }} />
      )}
      {index > 0 && step(-1)}
      {next && handle("travel")}
      {handle("end")}
      {next && step(1)}
      {dragged && (
        <div
          id="edgeReadout"
          aria-hidden
          style={{
            left: `clamp(120px, ${percent(place(view, at))}, 100% - 120px)`,
          }}
        >
          <b>
            {dragged === "end" ? tr("Ends") : tr("Travel starts")}{" "}
            {cueClock(at)}
          </b>
          <span>{spans}</span>
          {dragged === "end" && traded && (
            <span>
              {next.name}: {traded}
            </span>
          )}
          {snapped && <em>{tr("Snapped to playhead")}</em>}
        </div>
      )}
    </div>
  );
}

/** Handles for one formation, with keyboard control. */
export function BoundaryHandles({
  timeline,
  index,
  width,
}: {
  timeline: Timeline;
  index: number;
  width: number;
}) {
  const { view, draft, drafting, dragging, current, move, modes } = timeline;
  const data = useEditor((s) => s.data);

  function grip(kind: BoundaryKind, time: number): GripProps {
    // A pointer drag commits on release instead.
    const settle = () => {
      if (!dragging.current) timeline.commit();
    };
    return {
      onKeyDown: (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const large = e.shiftKey;
        let target = nudged(time, e.key, large);
        if (target === undefined) return;
        e.preventDefault();
        // Elsewhere the arrow keys step through formations.
        e.stopPropagation();
        if (dragging.current) return;
        const from = start(index);
        if (e.key === "Home") target = from;
        else if (e.key === "End") {
          const { forms } = get().data;
          target = from + forms[index].duration;
          if (kind === "end") {
            // An end that shifts the rest along has no useful maximum.
            if (modes.ripple || !forms[index + 1]) return;
            target += forms[index + 1].duration;
          }
        }
        timeline.adjust(index, kind, target);
      },
      // Holding a key makes one undo step.
      onKeyUp: (e) => {
        if (nudged(0, e.key, false) !== undefined) settle();
      },
      onBlur: settle,
      // Tabbing to a handle that is out of view brings it back.
      onFocus: () => {
        if (drafting.current) return;
        const next = revealView(current(), end(), time, false);
        if (next) move(next);
      },
    };
  }
  /** Focus moves on to the handles, which also announces them. */
  function pick(i: number) {
    flushSync(() => timeline.pick(i));
    document.getElementById("formationEnd")?.focus();
  }
  return (
    <Handles
      forms={draft?.forms ?? data.forms}
      index={index}
      view={view}
      width={width}
      dragged={draft?.kind}
      ripple={modes.ripple}
      snapped={draft?.plan.snapped}
      grip={grip}
      pick={pick}
    />
  );
}
