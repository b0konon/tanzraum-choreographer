import { language, tr } from "./i18n";
import { useMemo, type CSSProperties } from "react";
import { inkOn } from "./contrast";
import { rehearsalCues } from "./cues";
import { clamp, start, useEditor } from "./editor";
import { stageSettings } from "./formations";
import type {
  Facing,
  Formation,
  PathControl,
  Point,
  Routine,
  Wing,
} from "./model";
import { ObstacleLayer } from "./ObstacleLayer";
import { isCubic, pathMoves, pathPoint } from "./paths";
import { route } from "./PathTools";
import { facingLabels } from "./SelectionTools";
import { staysOff } from "./selection";
import { nearestDancer } from "./pointers";
import { Button } from "./shared";
import { GridLines } from "./StageBackdrop";
import { moveProgress } from "./timing";
import { useMarkers } from "./useMarkers";
import { wingPoint } from "./wings";
import { GhostLayer } from "./GhostPositions";
import { ghostFrames } from "./ghosts";
import {
  useRehearsalLook,
  usualLook,
  type RehearsalLook,
} from "./rehearsalLook";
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

/**
 * What is left of a path at t. It is drawn from its end, so that the dots stay
 * in place while the dancer passes them.
 */
export function pathAhead(
  from: Point,
  to: Point,
  control: PathControl | null | undefined,
  t: number,
) {
  const between = (a: Point, b: Point) => pathPoint(a, b, null, t),
    here = pathPoint(from, to, control, t);
  if (!control) return route(to, here);
  if (!isCubic(control)) return route(to, here, between(control, to));
  const [a, b] = control,
    last = between(b, to);
  return route(to, here, [last, between(between(a, b), last)]);
}

/** The way to everyone's next position. `always` shows it before they leave. */
function Routes({
  data,
  index,
  progress,
  mirrored,
  chosen,
  always,
}: {
  data: Routine;
  index: number;
  progress: number;
  mirrored: boolean;
  chosen: number | null;
  always: boolean;
}) {
  const form = data.forms[index],
    next = data.forms[index + 1];
  if (!next || (!progress && !always)) return null;
  const flip = ([x, y]: Point): Point => [mirrored ? 100 - x : x, y];
  const moves = data.dancers.flatMap(({ color }, i) => {
    const t = moveProgress(progress, form.timings?.[i]);
    if ((!t && !always) || t === 1 || staysOff(form, next, i)) return [];
    const from = flip(wingPoint(form.points[i], form.wings?.[i])),
      to = flip(wingPoint(next.points[i], next.wings?.[i])),
      bend = form.controls?.[i],
      control =
        bend &&
        (isCubic(bend)
          ? ([flip(bend[0]), flip(bend[1])] as [Point, Point])
          : flip(bend));
    if (!pathMoves(from, to, control)) return [];
    return {
      i,
      color,
      to,
      off: next.wings?.[i],
      faded: chosen !== null && chosen !== i ? "faded" : undefined,
      line: pathAhead(from, to, control, t),
    };
  });
  return (
    <div className="rehearsalRoutes" aria-hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {/* A picture would swallow the dots. */}
        {data.background &&
          moves.map(({ i, faded, line }) => (
            <path
              key={i}
              className={"under " + (faded ?? "")}
              d={line}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        {moves.map(({ i, color, faded, line }) => (
          <path
            key={i}
            className={faded}
            d={line}
            style={{ "--dancer": color } as CSSProperties}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {moves.map(
        ({ i, color, to, off, faded }) =>
          !off && (
            <i
              key={i}
              className={faded}
              style={
                {
                  "--dancer": color,
                  left: to[0] + "%",
                  top: to[1] + "%",
                } as CSSProperties
              }
            />
          ),
      )}
    </div>
  );
}

/** Who the current cues are meant for, except those for everyone. */
export function cuedDancers(data: Routine, time: number, dancer?: number) {
  const ids = rehearsalCues(data, time, dancer).current.flatMap(({ target }) =>
    target === "all"
      ? []
      : "dancer" in target
        ? target.dancer
        : (data.groups?.find(({ id }) => id === target.group)?.members ?? []),
  );
  return [...new Set(ids)].sort((a, b) => a - b);
}

/** Whether a name at the front would cover the word below the floor. */
const reachesFront = ({ forms }: Routine) =>
  forms.some(({ points, wings }) =>
    points.some(
      ([x, y], i) => y > 87 && Math.abs(x - 50) < 20 && !wings?.[i],
    ),
  );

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
  cued = [],
  look = usualLook,
}: {
  data: Routine;
  index: number;
  progress: number;
  mirrored: boolean;
  focus: number | null;
  onFocus: (id: number | null) => void;
  cued?: number[]; // These get a ring.
  look?: RehearsalLook;
}) {
  const { dancers, forms } = data,
    stage = stageSettings(data),
    { width, depth } = stage;
  const places = dancers.map((_, i) =>
    dancerPlace(forms[index], forms[index + 1], i, progress, mirrored),
  );
  // The chosen dancer may have left the roster.
  const chosen = focus !== null && dancers[focus] ? focus : null;
  const note = chosen === null ? "" : describe(places[chosen]);
  // As in the editor, a routine that uses the wings always shows them, so the
  // floor keeps its size from one formation to the next.
  const docks = forms.some((form) => form.wings?.some(Boolean));

  const markers = useMarkers(data, "rehearsal");
  const ghosts = useMemo(
    () => ghostFrames(forms, index, look.ghosts),
    [forms, index, look.ghosts],
  );
  const marker = (i: number, className: string) => {
    const { name, color } = dancers[i],
      place = places[i],
      where = describe(place);
    return (
      <Button
        key={i}
        className={
          className +
          (cued.includes(i) ? " cued" : "") +
          (chosen === null || chosen === i ? "" : " dimmed")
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
            "--initial": inkOn(color),
            ...(place.state !== "waiting" && {
              left: place.point[0] + "%",
              top: place.point[1] + "%",
            }),
          } as CSSProperties
        }
        onClick={(e) => {
          const who =
            e.detail && place.state !== "waiting"
              ? nearestDancer(e, e.currentTarget)
              : i;
          onFocus(chosen === who ? null : who);
        }}
      >
        <span className="rehearsalDisc">
          {place.facing !== null && (
            <i
              aria-hidden
              style={{ transform: `rotate(${place.facing}deg)` }}
            />
          )}
          {place.state === "waiting" ? name[0] : markers.initials[i]}
        </span>
        <span
          className="rehearsalName"
          style={
            place.state === "waiting" || chosen === i
              ? undefined
              : markers.name(index, i)
          }
        >
          {name}
        </span>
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
      <div
        className={
          "rehearsalLayout" +
          (docks ? " winged" : "") +
          (reachesFront(data) ? " deep" : "")
        }
      >
        {docks && dock("left")}
        <div className="rehearsalArea">
          <div
            className="rehearsalFrame"
            style={{ "--ratio": width / depth } as CSSProperties}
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
              ref={markers.ref}
              className={
                "rehearsalFloor" +
                (mirrored ? " mirrored" : "") +
                (look.grid ? "" : " plain") +
                markers.className
              }
              style={
                {
                  "--crowd": Math.min(1, Math.sqrt(10 / dancers.length)),
                  ...markers.style,
                } as CSSProperties
              }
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
              {look.grid && <GridLines stage={stage} />}
              <ObstacleLayer obstacles={data.obstacles} mirrored={mirrored} />
              {look.paths !== "off" && (
                <Routes
                  {...{ data, index, progress, mirrored, chosen }}
                  always={look.paths === "always"}
                />
              )}
              <GhostLayer
                frames={ghosts}
                initials={markers.initials}
                {...{ dancers, mirrored, chosen }}
              />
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
  const look = useRehearsalLook();
  const { focus } = props,
    dancer = focus !== null && data.dancers[focus] ? focus : undefined,
    // A text, because a new list would render every frame.
    cued = useEditor((s) => cuedDancers(s.data, s.time, dancer).join());
  return (
    <RehearsalView
      {...props}
      data={data}
      index={index}
      progress={progress}
      look={look}
      cued={cued ? cued.split(",").map(Number) : []}
    />
  );
}
