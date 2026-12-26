import { tr } from "./i18n";
import type { ComponentProps } from "react";
import { planBoundary, type BoundaryKind } from "./boundaries";
import { clamp, end, fineClock, get, start, useEditor } from "./editor";
import { blockGap } from "./FormationBlocks";
import type { Formation } from "./model";
import { brief, percent, place, type Viewport } from "./timeline";
import { seconds } from "./timingEditing";
import { nudged, revealView, type Timeline } from "./TimelineView";
import "./boundaries.css";

// What a finger gets, and the least from one handle's middle to the next.
export const gripWidth = 44,
  barStep = 16;

/** Snapped cues can fall between tenths, so those show their hundredths. */
export function cueClock(time: number) {
  const hundredths = Math.round(time * 100);
  return brief(fineClock(hundredths / 100, hundredths % 10 ? 2 : 1));
}

type GripPlace = { bar: number; left: number };
/**
 * The middle of each handle's bar and the left edge of its area to grab, in
 * pixels. Where the areas would overlap, they part halfway between the bars and
 * reach outwards instead. A move without any length pushes the bars apart.
 */
export function gripPlaces(
  width: number,
  ends: number,
  travel?: number,
): { end: GripPlace; travel?: GripPlace } {
  // They stay over the panel, clear of the buttons beside the timeline.
  const edge = (bar: number) =>
      clamp(bar - gripWidth / 2, -10, width + 10 - gripWidth),
    visible = (x: number) => x > -1 && x < width + 1;
  let end = clamp(ends, 0, width);
  if (travel === undefined) return { end: { bar: end, left: edge(end) } };
  let start = clamp(travel, 0, width);
  // Out of view, a handle takes no room from the other one.
  if (!visible(ends) || !visible(travel))
    return {
      travel: { bar: start, left: edge(start) },
      end: { bar: end, left: edge(end) },
    };
  if (end - start < barStep) {
    end = clamp((end + start + barStep) / 2, barStep, width);
    start = end - barStep;
  }
  const split = (end + start) / 2;
  return {
    travel: { bar: start, left: Math.min(edge(start), split - gripWidth) },
    end: { bar: end, left: Math.max(edge(end), split) },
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
}: {
  forms: Formation[];
  index: number;
  view: Viewport;
  width: number;
  dragged?: BoundaryKind;
  ripple?: boolean;
  snapped?: boolean; // The dragged boundary sits on the playhead.
  grip?: (kind: BoundaryKind, time: number) => GripProps;
}) {
  const f = forms[index],
    next = forms[index + 1],
    from = forms.slice(0, index).reduce((sum, f) => sum + f.duration, 0),
    ends = from + f.duration,
    leaves = ends - f.travel;
  const places = gripPlaces(
    width,
    // On the block, which ends a little before the next one starts.
    place(view, ends) * width - blockGap,
    next && place(view, leaves) * width,
  );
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
      shown = visible(time) || dragged === kind,
      { bar, left } = places[kind]!;
    return (
      <button
        type="button"
        role="slider"
        id={kind === "end" ? "formationEnd" : "travelStart"}
        className={
          "edgeGrip" +
          (shown ? "" : " away") +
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
        style={{ left }}
        {...grip?.(kind, time)}
      >
        <i style={{ left: bar - left }} />
      </button>
    );
  };
  const at = dragged === "travel" ? leaves : ends;
  return (
    <div id="edges">
      {next && handle("travel")}
      {handle("end")}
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
    />
  );
}
