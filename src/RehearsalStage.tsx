import { language, tr } from "./i18n";
import type { CSSProperties } from "react";
import { clamp, start, useEditor } from "./editor";
import { stageSettings } from "./formations";
import type { Facing, Formation, Point, Routine, Wing } from "./model";
import { ObstacleLayer } from "./ObstacleLayer";
import { pathPoint } from "./paths";
import { facingLabels } from "./SelectionTools";
import { staysOff } from "./selection";
import { Button } from "./shared";
import { moveProgress } from "./timing";
import { wingPoint } from "./wings";
import "./rehearsal-stage.css";

// Left and right are the viewer's, after any mirroring.
export type Place = {
  point: Point; // In stage %, below 0 or above 100 beside the floor.
  side: Wing; // The wing this dancer is in or passing through.
  state: "onstage" | "waiting" | "entering" | "leaving";
  facing: Facing;
};

export function mirrorFacing(facing: Facing): Facing {
  return facing === null ? null : (((360 - facing) % 360) as Facing);
}

// Progress is the elapsed fraction of the formation's travel time.
export function dancerPlace(
  form: Formation,
  next: Formation | undefined,
  i: number,
  progress: number,
  mirrored = false,
): Place {
  const from = wingPoint(form.points[i], form.wings?.[i]),
    to = next ? wingPoint(next.points[i], next.wings?.[i]) : from,
    off = staysOff(form, next, i),
    t = off ? 0 : moveProgress(progress, form.timings?.[i]),
    [x, y] = pathPoint(from, to, form.controls?.[i], t);
  // An early exit already waits in the next formation's wing.
  const waiting =
    off || (t === 0 ? form : t === 1 ? next : undefined)?.wings?.[i];
  const shown = mirrored ? 100 - x : x,
    side = shown < 0 ? "left" : shown > 100 ? "right" : null,
    facing = form.facing?.[i] ?? null;
  return {
    point: [shown, y],
    side,
    state: waiting
      ? "waiting"
      : !side
        ? "onstage"
        : form.wings?.[i]
          ? "entering"
          : "leaving",
    facing: mirrored ? mirrorFacing(facing) : facing,
  };
}

const whereabouts = {
  get waiting() {
    return tr("waiting in the");
  },
  get entering() {
    return tr("entering from the");
  },
  get leaving() {
    return tr("leaving to the");
  },
};
const describe = ({ state, side }: Place) =>
  state === "onstage"
    ? ""
    : tr("{0} {1} wing", whereabouts[state], side && tr(side));

export function RehearsalView({
  data,
  index,
  progress,
  mirrored,
  focus,
  onFocus,
}: {
  data: Routine;
  index: number;
  progress: number;
  mirrored: boolean;
  focus: number | null;
  onFocus: (id: number | null) => void;
}) {
  const { dancers, forms } = data,
    { width, depth } = stageSettings(data),
    longest = Math.max(width, depth),
    step = longest > 25 ? Math.ceil(longest / 20) : longest < 3 ? 0.25 : 1;
  const places = dancers.map((_, i) =>
    dancerPlace(forms[index], forms[index + 1], i, progress, mirrored),
  );
  // The chosen dancer may have left the roster.
  const chosen = focus !== null && dancers[focus] ? focus : null;
  const note = chosen === null ? "" : describe(places[chosen]);
  // As in the editor, a routine that uses the wings always shows them, so the
  // floor keeps its size from one formation to the next.
  const docks = forms.some((form) => form.wings?.some(Boolean));

  const marker = (i: number, className: string) => {
    const { name, color } = dancers[i],
      place = places[i],
      where = describe(place);
    return (
      <Button
        key={i}
        className={
          className + (chosen === null || chosen === i ? "" : " dimmed")
        }
        data-index={i}
        aria-pressed={chosen === i}
        aria-label={
          name +
          (where && ", " + where) +
          (place.facing === null
            ? ""
            : tr(", facing") + " " + facingLabels[place.facing])
        }
        style={
          {
            "--dancer": color,
            ...(place.state !== "waiting" && {
              left: place.point[0] + "%",
              top: place.point[1] + "%",
            }),
          } as CSSProperties
        }
        onClick={() => onFocus(chosen === i ? null : i)}
      >
        <span className="rehearsalDisc">
          {place.facing !== null && (
            <i
              aria-hidden
              style={{ transform: `rotate(${place.facing}deg)` }}
            />
          )}
          {name[0]}
        </span>
        <span className="rehearsalName">{name}</span>
      </Button>
    );
  };
  const dock = (side: "left" | "right") => {
    const ids = dancers.flatMap((_, i) =>
      places[i].state === "waiting" && places[i].side === side ? [i] : [],
    );
    // Upstage first, matching the order from the top of the floor.
    ids.sort((a, b) => places[a].point[1] - places[b].point[1]);
    const name = side === "left" ? tr("Left wing") : tr("Right wing");
    return (
      <div className={"rehearsalWing " + side} role="group" aria-label={name}>
        <b>{name}</b>
        <div>{ids.map((i) => marker(i, "rehearsalWaiting"))}</div>
      </div>
    );
  };

  return (
    <div className="rehearsalStage">
      <div className={"rehearsalLayout" + (docks ? " winged" : "")}>
        {docks && dock("left")}
        <div className="rehearsalArea">
          <div
            className="rehearsalFrame"
            style={
              {
                "--ratio": width / depth,
                // Large casts get smaller markers.
                "--crowd": Math.min(1, Math.sqrt(10 / dancers.length)),
              } as CSSProperties
            }
          >
            {!note && <div className="rehearsalEdge">{tr("Backstage")}</div>}
            <div className="rehearsalNote" role="status">
              {note && (
                <span>
                  <b>{dancers[chosen!].name}</b>
                  <span>
                    {language === "de" ? " " : " is "}
                    {note}
                  </span>
                </span>
              )}
            </div>
            <div
              className={"rehearsalFloor" + (mirrored ? " mirrored" : "")}
              style={{
                backgroundSize: `${(100 * step) / width}% ${(100 * step) / depth}%`,
              }}
            >
              {data.background && (
                <div className="rehearsalBackdrop" aria-hidden>
                  <img
                    src={data.background.src}
                    alt=""
                    draggable={false}
                    style={{
                      objectFit: data.background.fit,
                      opacity: data.background.opacity,
                    }}
                  />
                </div>
              )}
              <ObstacleLayer obstacles={data.obstacles} mirrored={mirrored} />
              {places.map(
                ({ state }, i) =>
                  state !== "waiting" && marker(i, "rehearsalDancer"),
              )}
            </div>
            <div className="rehearsalEdge audience">{tr("Audience")}</div>
          </div>
        </div>
        {docks && dock("right")}
      </div>
    </div>
  );
}

// Fills its parent, which must have a definite size. Never changes the routine.
export function RehearsalStage(props: {
  mirrored: boolean;
  focus: number | null;
  onFocus: (id: number | null) => void;
}) {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index);
  // Holds render once, since progress only changes during travel.
  const progress = useEditor((s) => {
    const { duration, travel } = data.forms[index];
    return data.forms[index + 1] && travel
      ? clamp((s.time - start(index, data) - duration + travel) / travel, 0, 1)
      : 0;
  });
  return (
    <RehearsalView {...props} data={data} index={index} progress={progress} />
  );
}
