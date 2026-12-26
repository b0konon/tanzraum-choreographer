import { memo, useEffect, useRef, type KeyboardEvent } from "react";
import { deleteFormation } from "./DeleteTools";
import { clock, get, open, select, start, useEditor } from "./editor";
import { stageSettings } from "./formations";
import { tr } from "./i18n";
import type { Formation, Routine } from "./model";
import { Button, Icon, Mini } from "./shared";
import { brief, percent, place, type Viewport } from "./timeline";
import "./blocks.css";

// Matches the space after each block in blocks.css.
export const blockGap = 4;
const inset = 6;

/**
 * What fits on a block, in pixels from its left edge. Room runs out for the
 * name first, then for the picture. `hold` is the part before the move.
 */
export function arrange(width: number, hold: number, handles = false) {
  const moving = width - hold,
    // The handles stand on the start of the move and on the end.
    beside = handles ? 8 : inset,
    last = handles ? 14 : inset;
  let from = inset,
    room = hold - inset - (moving > 0 ? beside : last);
  if (moving > 0 && room < 40) {
    const other = moving - beside - last;
    if (!handles) room = width - 2 * inset;
    else if (other > room) {
      from = hold + beside;
      room = other;
    }
  }
  const picture = room >= 20 ? Math.min(66, room) : 0;
  return {
    from,
    picture,
    // Without handles in its way, a name may reach into the move.
    name: room < 40 ? 0 : handles ? room : width - from - inset,
    arrow: moving >= 30 && hold + moving / 2 - 11 > from + picture,
  };
}

type Look = { data: Routine; form: Formation; width: number; height: number };
/** The formation on its stage, as large as it fits. */
const Picture = memo(
  ({ data, form, width, height }: Look) => {
    const { width: w, depth } = stageSettings(data),
      wide = Math.min(width, (height * w) / depth);
    return (
      <span
        className="picture"
        style={{ width: wide, height: (wide * depth) / w }}
      >
        <Mini data={data} points={form.points} wings={form.wings} tile />
      </span>
    );
  },
  // Moving a boundary changes only the durations.
  (a, b) =>
    a.data === b.data &&
    a.form.points === b.form.points &&
    a.form.wings === b.form.wings &&
    a.width === b.width &&
    a.height === b.height,
);

/**
 * Buttons that each stand for a formation. Only the current one is a tab stop.
 * The arrow keys step through them, as they do everywhere in the editor.
 */
function useFormationButtons(index: number, count: number) {
  const box = useRef<HTMLDivElement>(null),
    deleting = useRef(false);
  useEffect(() => {
    // Focus follows the arrow keys, so that Delete means the marked block.
    // Deleting the last block leaves the focus nowhere.
    const { activeElement } = document;
    if (
      (!get().playing && box.current?.contains(activeElement)) ||
      (deleting.current && activeElement === document.body)
    )
      box.current
        ?.querySelector<HTMLElement>("[aria-current]")
        ?.focus({ preventScroll: true });
    deleting.current = false;
  }, [index, count]);
  function onKeyDown(e: KeyboardEvent, i: number) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.key === "Home") select(0);
    else if (e.key === "End") select(count - 1);
    else if (e.key === "Delete" || e.key === "Backspace") {
      // Playback can move on from the focused block.
      if (e.repeat || i !== index) return;
      deleting.current = count > 1;
      deleteFormation();
    } else return;
    e.preventDefault();
  }
  const props = (form: Formation, i: number, from: number) => ({
    "data-block": i,
    "aria-current": i === index || undefined,
    "aria-keyshortcuts": i === index ? "Delete" : undefined,
    "aria-label": `${i + 1}. ${form.name}, ${brief(clock(from))}`,
    title: form.name,
    tabIndex: i === index ? 0 : -1,
    onKeyDown: (e: KeyboardEvent) => onKeyDown(e, i),
  });
  return { box, props };
}

/**
 * The formations on the timeline's scale. The timeline handles their pointers,
 * so that a drag that starts on one still scrubs, pans or zooms.
 */
export function Blocks({
  data,
  forms,
  index,
  held = index,
  view,
  width,
  height,
  onReveal,
}: {
  data: Routine;
  forms: Formation[]; // Those of the routine, or how a drag changes them.
  index: number;
  held?: number; // The one with the handles.
  view: Viewport;
  width: number;
  height: number;
  onReveal?: (time: number) => void; // Focus went to one out of view.
}) {
  const { box, props } = useFormationButtons(index, forms.length);
  let next = 0;
  return (
    <div id="blocks" ref={box} role="group" aria-label={tr("Formations")}>
      {forms.map((f, i) => {
        const begin = next;
        const from = place(view, next),
          to = place(view, (next += f.duration)),
          // Clip at the edges so that the name of a long block stays in view.
          left = Math.max(0, from),
          right = Math.min(1, to),
          // Assistive tools select. The timeline has already handled a tap.
          act = (e: { detail: number }) => {
            if (!e.detail) select(i);
          };
        if (right <= left)
          return (
            <button
              key={i}
              type="button"
              className="away"
              style={{ left: from >= 1 ? "100%" : 0 }}
              onClick={act}
              onFocus={() => onReveal?.(begin)}
              {...props(f, i, begin)}
            />
          );
        // The last formation has nowhere to travel.
        const travel = i < forms.length - 1 ? f.travel : 0,
          leaves = travel ? Math.max(left, place(view, next - travel)) : right,
          moves = leaves < right,
          wide = (right - left) * width - (to > 1 + 1e-9 ? 0 : blockGap),
          look = arrange(
            Math.max(0, wide),
            moves ? (leaves - left) * width : Math.max(0, wide),
            i === held,
          );
        return (
          <button
            key={i}
            type="button"
            className={[
              i === held && "held",
              from < -1e-9 && "cutLeft",
              to > 1 + 1e-9 && "cutRight",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ left: percent(left), width: percent(right - left) }}
            onClick={act}
            {...props(f, i, begin)}
          >
            <i className="face" />
            {moves && (
              <i
                className={"travel" + (leaves <= left ? " whole" : "")}
                style={{ left: percent((leaves - left) / (right - left)) }}
              >
                {look.arrow && <Icon name="arrow-right" />}
              </i>
            )}
            {look.picture > 0 && (
              <span
                className={"look" + (look.name ? "" : " bare")}
                style={{ left: look.from }}
              >
                <Picture
                  data={data}
                  form={f}
                  width={look.picture}
                  height={Math.min(46, height - (look.name ? 32 : 14))}
                />
                {look.name > 0 && (
                  <b style={{ maxWidth: look.name }}>{f.name}</b>
                )}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** The formations in a row, where the screen is too low for the timeline. */
export function FormationStrip() {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    { forms } = data;
  const { box, props } = useFormationButtons(index, forms.length);
  useEffect(() => {
    box.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index, data]);
  return (
    <div
      id="formationStrip"
      ref={box}
      role="group"
      aria-label={tr("Formations")}
    >
      {forms.map((f, i) => (
        <button
          key={i}
          type="button"
          onClick={() => select(i)}
          {...props(f, i, start(i, data))}
        >
          <Picture data={data} form={f} width={50} height={35} />
          <b>{f.name}</b>
        </button>
      ))}
      <AddTile />
    </div>
  );
}

export const AddTile = () => (
  <Button
    id="addTile"
    title={tr("Add formation")}
    aria-label={tr("Add formation")}
    symbol="plus"
    onClick={() => open("add")}
  />
);
