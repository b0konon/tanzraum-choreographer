import { tr, quantity } from "./i18n";
import { useState } from "react";
import { stageSettings } from "./formations";
import type { Formation, Routine } from "./model";
import { inkOn } from "./contrast";
import { Button, dotSize, initial, meters, Mini } from "./shared";
import "./cast-preview.css";

const dancerCount = (n: number) => quantity(n, "dancer");
const wingSides = ["left", "right"] as const;

/** The formation's dancers by place, in roster order. */
function places({ dancers }: Routine, form: Formation) {
  const at = (side: "left" | "right" | null) =>
    dancers.flatMap((_, i) => ((form.wings?.[i] ?? null) === side ? [i] : []));
  return { onstage: at(null), left: at("left"), right: at("right") };
}

// Dancers can share a color, so initials tell their markers apart. This lies
// over Mini and has to match its scale and marker size.
function Initials({
  data,
  form,
  ids,
}: {
  data: Routine;
  form: Formation;
  ids: number[];
}) {
  const { width, depth } = stageSettings(data),
    scale = 100 / Math.max(width, depth),
    w = width * scale,
    h = depth * scale;
  return (
    <svg
      viewBox={`-5 -5 ${w + 10} ${h + 10}`}
      fontSize={1.35 * dotSize(form.points.length)}
      aria-hidden
    >
      {ids.map((i) => (
        <text
          key={i}
          x={(form.points[i][0] * w) / 100}
          y={(form.points[i][1] * h) / 100}
          fill={inkOn(data.dancers[i].color)}
        >
          {initial(data.dancers[i].name)}
        </text>
      ))}
    </svg>
  );
}

function Lineup({
  label,
  data,
  index,
}: {
  label: string;
  data: Routine;
  index: number;
}) {
  const form = data.forms[index];
  const caption = (
    <figcaption>
      <strong>{label}</strong>
      <span>{dancerCount(data.dancers.length)}</span>
    </figcaption>
  );
  if (!form)
    return (
      <figure className="castLineup">
        {caption}
        <p className="castMissing">
          {tr("No formation") + " "}
          {index + 1}
          {" " + tr("in this lineup.")}
        </p>
      </figure>
    );
  const { onstage, ...wings } = places(data, form),
    waiting = wings.left.length + wings.right.length,
    { width, depth } = stageSettings(data);
  return (
    <figure className="castLineup">
      {caption}
      <div className="castFloor">
        <Mini data={data} points={form.points} wings={form.wings} />
        <Initials data={data} form={form} ids={onstage} />
      </div>
      {/* The same picture in words for screen readers. */}
      <ul
        className="castPositions"
        aria-label={tr("{0} stage positions", label)}
      >
        {onstage.map((i) => (
          <li key={i}>
            {data.dancers[i].name}: {meters((form.points[i][0] * width) / 100)}
            {" " + tr("from the left,")}{" "}
            {meters((form.points[i][1] * depth) / 100)}
            {" " + tr("from the back")}
          </li>
        ))}
      </ul>
      <b>{form.name}</b>
      <p>
        {onstage.length}
        {" " + tr("onstage ·") + " "}
        {waiting || tr("none")}
        {" " + tr("in wings")}
      </p>
      {wingSides.map(
        (side) =>
          wings[side].length > 0 && (
            <p key={side}>
              {side === "left" ? tr("Left") : tr("Right")}
              {" " + tr("wing:")}{" "}
              {wings[side].map((i) => data.dancers[i].name).join(", ")}
            </p>
          ),
      )}
    </figure>
  );
}

/**
 * Compares two lineups one formation at a time, matched by their order.
 * Browsing stays in here. It never moves the editor or changes a routine.
 */
export function CastPreview({
  original,
  variation,
  initialIndex,
  notes,
}: {
  original: Routine;
  variation: Routine;
  initialIndex: number;
  notes?: string[]; // What changed in each formation.
}) {
  const [chosen, choose] = useState(initialIndex);
  const last = Math.max(original.forms.length, variation.forms.length, 1) - 1,
    index = Math.min(Math.max(chosen, 0), last);
  // aria-disabled keeps keyboard focus on the button at either end.
  const step = (delta: number, title: string) => (
    <Button
      title={title}
      symbol={delta < 0 ? "chevron-left" : "chevron-right"}
      aria-disabled={index === (delta < 0 ? 0 : last)}
      onClick={() => choose(Math.min(Math.max(index + delta, 0), last))}
    />
  );
  return (
    <div
      className="castPreview rows"
      role="group"
      aria-label={tr("Lineup comparison")}
    >
      <div className="castSteps">
        {step(-1, tr("Previous formation"))}
        <span role="status">
          {tr("Formation") + " "}
          {index + 1}
          {" " + tr("of") + " "}
          {last + 1}
        </span>
        {step(1, tr("Next formation"))}
      </div>
      <div className="castLineups">
        <Lineup label={tr("Original")} data={original} index={index} />
        <Lineup label={tr("Alternate")} data={variation} index={index} />
      </div>
      {notes?.[index] && <p className="hint castPreviewNote">{notes[index]}</p>}
    </div>
  );
}
