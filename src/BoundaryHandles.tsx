import type { ComponentProps } from "react";
import type { BoundaryKind } from "./boundaries";
import { clamp, end, fineClock, get, start, useEditor } from "./editor";
import type { Formation } from "./model";
import { percent, place, type Viewport } from "./timeline";
import { seconds } from "./timingEditing";
import { nudged, revealView, type Timeline } from "./TimelineView";
import "./boundaries.css";

// Wide enough for a finger. Matches the width in boundaries.css.
export const gripWidth = 56;

/**
 * Left edges of the two handles, in pixels. Travel hangs to the left of its
 * line and the end to the right, so they stay apart even without travel time.
 */
export function gripPlaces(width: number, ends: number, travel?: number) {
  if (travel === undefined) return { end: clamp(ends, 0, width - gripWidth) };
  // Out of view, a handle takes no room from the other one.
  const paired = ends >= 0 && ends <= width && travel >= 0 && travel <= width;
  const left = clamp(
    travel - gripWidth,
    0,
    width - gripWidth * (paired ? 2 : 1),
  );
  return {
    travel: left,
    end: clamp(ends, paired ? left + gripWidth : 0, width - gripWidth),
  };
}

type GripProps = ComponentProps<"button">;
export function Handles({
  forms,
  index,
  view,
  width,
  dragged,
  grip,
}: {
  forms: Formation[];
  index: number;
  view: Viewport;
  width: number;
  dragged?: BoundaryKind;
  grip?: (kind: BoundaryKind, time: number) => GripProps;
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
  );
  // At the right edge the end handle has to sit on the left of its line.
  const flipped = lefts.end + gripWidth / 2 < place(view, ends) * width;
  const visible = (time: number) => {
    const x = place(view, time);
    return x > -1e-9 && x < 1 + 1e-9;
  };
  const shortest = Math.max(0.1, next ? f.travel : 0);
  const hold = next ? f.duration - f.travel : f.duration,
    spans = next
      ? `${seconds(hold)} hold, ${seconds(f.travel)} travel`
      : `${seconds(hold)} hold`;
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
          (kind === "end" && flipped ? " flipped" : "")
        }
        data-boundary={kind}
        data-index={index}
        title={
          kind === "end"
            ? "Drag to change when this formation ends"
            : "Drag to change when travel starts"
        }
        aria-label={
          kind === "end"
            ? `When ${f.name} ends`
            : `When travel to ${next.name} starts`
        }
        aria-valuemin={Number((kind === "end" ? from + shortest : from).toFixed(2))}
        aria-valuemax={Number((kind === "end" ? from + 3600 : ends).toFixed(2))}
        aria-valuenow={Number(time.toFixed(2))}
        aria-valuetext={`${fineClock(time)}, ${spans}`}
        style={{ left: lefts[kind] }}
        {...grip?.(kind, time)}
      >
        {kind === "end" ? "End" : "Travel"}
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
      {next && handle("travel")}
      {handle("end")}
      {dragged && (
        <div
          id="edgeReadout"
          aria-hidden
          style={{
            left: `clamp(110px, ${percent(place(view, at))}, 100% - 110px)`,
          }}
        >
          <b>
            {dragged === "end" ? "Ends" : "Travel starts"} {fineClock(at)}
          </b>
          {spans}
        </div>
      )}
    </div>
  );
}

/** Handles for the formation at the playhead, with keyboard control. */
export function BoundaryHandles({
  timeline,
  width,
}: {
  timeline: Timeline;
  width: number;
}) {
  const { view, draft, drafting, held, dragging, current, move } = timeline;
  const data = useEditor((s) => s.data),
    playhead = useEditor((s) => s.index);
  const index =
    draft?.index ?? (held?.data === data ? held.index : playhead);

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
          // An end has no useful maximum.
          if (kind === "end") return;
          target = from + get().data.forms[index].duration;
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
  return (
    <Handles
      forms={draft?.forms ?? data.forms}
      index={index}
      view={view}
      width={width}
      dragged={draft?.kind}
      grip={grip}
    />
  );
}
