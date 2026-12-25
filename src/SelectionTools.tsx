import { useRef, useEffect, useState, type PointerEvent } from "react";
import { Button, type SymbolName } from "./shared";
import { edit, open, select, set, clamp, useEditor } from "./editor";
import {
  movable,
  onStage,
  unlocked,
  setLocked,
  setFacing,
  arrange,
  translate,
  inBox,
  type Operation,
  transformGroup,
  identity,
  type Transform,
  snapDelta,
} from "./selection";
import type { Facing, Formation, Point, Stage, Wing } from "./model";
import { setWing } from "./wings";
import { RipplePicker } from "./RippleTools";

type Gesture = {
  id: number;
  marker: number | null;
  origin: Point;
  current?: Point;
  startX: number;
  startY: number;
  add: boolean;
};
const toggle = (ids: number[], i: number) =>
  ids.includes(i) ? ids.filter((k) => k !== i) : [...ids, i];
const position = (e: PointerEvent<HTMLDivElement>): Point => {
  const r = e.currentTarget.getBoundingClientRect();
  return [
    ((e.clientX - r.left) * 100) / r.width,
    ((e.clientY - r.top) * 100) / r.height,
  ];
};
const commands: [Operation, SymbolName, string, string][] = [
  ["swap", "arrow-left-right", "Swap", "Swap positions"],
  ["row", "align-vertical-justify-center", "Row", "Align in a row"],
  ["column", "align-horizontal-justify-center", "Column", "Align in a column"],
  [
    "spaceX",
    "align-horizontal-space-between",
    "Space X",
    "Space evenly across",
  ],
  [
    "spaceY",
    "align-vertical-space-between",
    "Space Y",
    "Space evenly vertically",
  ],
];

export const facingLabels = {
  0: "upstage",
  45: "upstage right on screen",
  90: "screen right",
  135: "downstage right on screen",
  180: "the audience",
  225: "downstage left on screen",
  270: "screen left",
  315: "upstage left on screen",
};

const compass: Facing[] = [315, 0, 45, 270, null, 90, 225, 180, 135];

function FacingPicker({ form, ids, disabled }: {
  form: Formation;
  ids: number[];
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button disabled={disabled} onClick={() => dialog.current?.showModal()}>
        Facing
      </Button>
      <dialog
        ref={dialog}
        className="picker facingPicker"
        aria-label="Set facing direction"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <strong>Facing · {ids.length} selected</strong>
        <div className="compass">
          {compass.map((value) => {
            const label = value === null ? "Clear facing" : "Face " + facingLabels[value];
            const current = ids.every((i) => (form.facing?.[i] ?? null) === value);
            return (
              <Button
                key={label}
                title={label}
                aria-label={label}
                aria-pressed={current}
                onClick={() => {
                  dialog.current?.close();
                  if (!current) edit((d, i) => setFacing(d.forms[i], ids, value));
                }}
              >
                {value === null ? "Clear" : (
                  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 21V3M4 11l8-8 8 8" transform={`rotate(${value} 12 12)`}
                      stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
                  </svg>
                )}
              </Button>
            );
          })}
        </div>
        Audience
        <Button onClick={() => dialog.current?.close()}>Cancel</Button>
      </dialog>
    </>
  );
}

const places: [Wing, SymbolName, string][] = [
  ["left", "arrow-left-to-line", "Left wing"],
  [null, "square", "On stage"],
  ["right", "arrow-right-to-line", "Right wing"],
];

export function WingPicker({ form, ids, disabled }: {
  form: Formation;
  ids: number[];
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const free = unlocked(form, ids),
    pinned = ids.length - free.length;
  return (
    <>
      <Button
        id="wings"
        title={free.length ? "Send to a wing or return" : "Unlock to send to a wing"}
        disabled={disabled || !free.length}
        onClick={() => dialog.current?.showModal()}
      >
        Wings
      </Button>
      <dialog
        ref={dialog}
        className="picker wingPicker"
        aria-label="Send dancers to a wing"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <strong>Wings · {free.length} selected</strong>
        <div className="places">
          {places.map(([wing, symbol, label]) => {
            const current = free.every((i) => (form.wings?.[i] ?? null) === wing);
            return (
              <Button
                key={label}
                data-wing={wing ?? "stage"}
                symbol={symbol}
                aria-pressed={current}
                onClick={() => {
                  dialog.current?.close();
                  if (!current) edit((d, i) => setWing(d.forms[i], free, wing));
                }}
              >
                {label}
              </Button>
            );
          })}
        </div>
        <p className="hint">
          Left and right as seen from the audience. Dancers return to the spot
          they left.
          {pinned > 0 && ` ${pinned} locked and staying put.`}
        </p>
        <Button onClick={() => dialog.current?.close()}>Cancel</Button>
      </dialog>
    </>
  );
}

export function useSelection(
  form: Formation,
  stage: Stage,
  snap: number,
  onTiming: (i: number) => void,
) {
  const { points } = form;
  const [transform, change] = useState<Transform | null>(null);
  const [ids, choose] = useState<number[] | null>(null);
  const [drag, gesture] = useState<Gesture | null>(null);
  const index = useEditor((s) => s.index),
    playing = useEditor((s) => s.playing),
    panel = useEditor((s) => s.panel);
  useEffect(() => {
    change(null);
  }, [points]);
  const active = ids !== null;
  const all = onStage(form);
  const exit = () => {
    change(null);
    choose(null);
    gesture(null);
  };
  useEffect(() => {
    exit();
  }, [index, points.length, panel]);
  useEffect(() => {
    if (playing) exit();
  }, [playing]);
  useEffect(() => {
    if (panel !== null) return;
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (transform) change(null);
        else exit();
      }
      if (transform) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        select(index);
        choose(onStage(form));
      }
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [index, form, panel, transform]);

  const selected = ids?.filter((i) => i < points.length) ?? [];
  const free = movable(form, selected),
    unpinned = unlocked(form, selected);
  const waiting = unpinned.filter((i) => form.wings?.[i]);
  const fixed = (i: number) => !movable(form, [i]).length;
  const transformed = transform
    ? transformGroup(points, free, stage, transform)
    : points;
  let visible = selected,
    preview = transformed ?? points,
    box = null;
  if (drag?.current) {
    const [x, y] = drag.origin,
      [a, b] = drag.current;
    if (drag.marker === null) {
      const inside = onStage(
        form,
        inBox(points, drag.origin, drag.current),
      );
      visible = drag.add ? [...new Set([...selected, ...inside])] : inside;
      box = (
        <div
          className="marquee"
          style={{
            left: Math.min(x, a) + "%",
            top: Math.min(y, b) + "%",
            width: Math.abs(x - a) + "%",
            height: Math.abs(y - b) + "%",
          }}
        />
      );
    } else if (!fixed(drag.marker)) {
      visible = selected.includes(drag.marker) ? selected : [drag.marker];
      const delta: Point = [a - x, b - y];
      preview = translate(
        points,
        movable(form, visible),
        snap ? snapDelta(points[drag.marker], delta, stage, snap) : delta,
      );
    }
  }
  const commit = (next: Point[]) => {
    if (next.some(([x, y], i) => x !== points[i][0] || y !== points[i][1]))
      edit((d, i) => {
        d.forms[i].points = next;
      });
  };
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (transform || drag || e.button !== 0 || !e.isPrimary) return;
    const target = (e.target as Element).closest<HTMLElement>(".person");
    const marker = target ? Number(target.dataset.index) : null;
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    if (marker === null && !active && !add && e.pointerType !== "mouse") return;
    if (active || add) select(index);
    else set({ playing: false });
    if (add && !active) choose([]);
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture({
      id: e.pointerId,
      marker,
      origin: position(e),
      startX: e.clientX,
      startY: e.clientY,
      add,
    });
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.current) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 5)
        return;
      select(index);
      if (drag.marker === null && !active) choose([]);
    }
    const [x, y] = position(e);
    gesture({
      ...drag,
      current:
        drag.marker === null ? [clamp(x, 0, 100), clamp(y, 0, 100)] : [x, y],
    });
  }
  function cancel(e: PointerEvent<HTMLDivElement>) {
    if (drag?.id === e.pointerId) gesture(null);
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    if (!drag || drag.id !== e.pointerId) return;
    gesture(null);
    if (drag.current) {
      if (drag.marker !== null && fixed(drag.marker)) return;
      if (active || drag.marker === null) choose(visible);
      if (drag.marker !== null) commit(preview);
    } else if (drag.marker === null) {
      if (active) choose([]);
    } else if (active || drag.add) choose(toggle(selected, drag.marker));
    else open(drag.marker);
  }
  const toolbar = transform ? (
    <div className="transformBar" role="group" aria-label="Rotate and mirror">
      <div className="transformControls">
        <Button
          title="Mirror left to right"
          aria-label="Mirror left to right"
          symbol="flip-vertical-2"
          aria-pressed={transform.flipX}
          onClick={() => change({ ...transform, flipX: !transform.flipX })}
        />
        <Button
          title="Mirror front to back"
          aria-label="Mirror front to back"
          symbol="flip-horizontal-2"
          aria-pressed={transform.flipY}
          onClick={() => change({ ...transform, flipY: !transform.flipY })}
        />
        <Button
          title="Rotate 90° counterclockwise"
          symbol="rotate-ccw"
          onClick={() =>
            change({
              ...transform,
              angle:
                transform.angle < -90
                  ? transform.angle + 270
                  : transform.angle - 90,
            })
          }
        />
        <input
          type="range"
          min="-180"
          max="180"
          aria-label="Rotation in degrees"
          value={transform.angle}
          onChange={(e) =>
            change({ ...transform, angle: e.target.valueAsNumber })
          }
        />
        <output>{transform.angle}°</output>
        <Button
          title="Rotate 90° clockwise"
          symbol="rotate-cw"
          onClick={() =>
            change({
              ...transform,
              angle:
                transform.angle > 90
                  ? transform.angle - 270
                  : transform.angle + 90,
            })
          }
        />
      </div>
      <Button onClick={() => change(null)}>Cancel</Button>
      <Button
        className="primary"
        disabled={!transformed}
        onClick={() => {
          if (transformed) commit(transformed);
          change(null);
        }}
      >
        Apply
      </Button>
    </div>
  ) : active ? (
    <div className="selectionBar" role="group" aria-label="Selection tools">
      <strong aria-live="polite">{visible.length} selected</strong>
      <div className="groupActions">
        <Button
          onClick={() => choose(all)}
          title="Select everyone on stage"
          disabled={
            selected.length === all.length && !selected.some((i) => form.wings?.[i])
          }
        >
          All
        </Button>
        <Button onClick={() => choose([])} disabled={!selected.length}>
          Clear
        </Button>
        {selected.length > 0 && (
          <FacingPicker form={form} ids={selected} disabled={!!drag} />
        )}
        {selected.length > 0 && (
          <Button
            disabled={!!drag}
            title={
              unpinned.length
                ? "Lock selected positions"
                : "Unlock selected positions"
            }
            onClick={() =>
              edit((d, i) => setLocked(d.forms[i], selected, unpinned.length > 0))
            }
          >
            {unpinned.length ? "Lock" : "Unlock"}
          </Button>
        )}
        {selected.length > 0 && (
          <WingPicker form={form} ids={selected} disabled={!!drag} />
        )}
        {waiting.length > 0 && (
          <Button
            id="returnDancers"
            title="Return waiting dancers to the stage"
            disabled={!!drag}
            onClick={() => edit((d, i) => setWing(d.forms[i], waiting, null))}
          >
            Return
          </Button>
        )}
        {selected.length === 1 && (
          <Button
            id="dancerTiming"
            title="Set when this dancer moves"
            disabled={!!drag}
            onClick={() => {
              exit();
              onTiming(selected[0]);
            }}
          >
            Timing
          </Button>
        )}
        {selected.length >= 2 && (
          <RipplePicker form={form} ids={selected} disabled={!!drag} />
        )}
        {free.length >= 2 && (
          <Button
            title="Rotate and mirror"
            aria-label="Rotate and mirror"
            symbol="rotate-cw"
            onClick={() => {
              select(index);
              change(identity);
            }}
          >
            <span>Transform</span>
          </Button>
        )}
        {!selected.length && (
          <span className="selectHint">Tap dancers or drag a box</span>
        )}
        {free.length >= 2 &&
          commands.map(([operation, symbol, text, label]) => {
            if (
              (operation === "swap" && free.length !== 2) ||
              (operation.startsWith("space") && free.length < 3)
            )
              return null;
            return (
              <Button
                key={operation}
                title={label}
                aria-label={label}
                symbol={symbol}
                onClick={() => commit(arrange(points, free, operation))}
              >
                <span>{text}</span>
              </Button>
            );
          })}
      </div>
      <Button className="primary" onClick={exit}>
        Done
      </Button>
    </div>
  ) : null;
  return {
    toolbar,
    transforming: !!transform,
    outside: !transformed,
    active,
    visible,
    preview,
    box,
    point:
      drag?.current && drag.marker !== null && !fixed(drag.marker)
        ? preview[drag.marker]
        : undefined,
    // Tap one waiting dancer or a whole wing. Taps toggle while selecting.
    pickWaiting: (who: number[]) => {
      if (transform || drag) return;
      select(index);
      set({ highlight: [] });
      choose(
        who.every((i) => selected.includes(i))
          ? selected.filter((i) => !who.includes(i))
          : [...new Set([...selected, ...who])],
      );
    },
    enter: () => {
      select(index);
      set({ highlight: [] });
      choose([]);
    },
    keyboard: (i: number) =>
      !transform && (active ? choose(toggle(selected, i)) : open(i)),
    events: {
      onPointerDown: begin,
      onPointerMove: move,
      onPointerUp: finish,
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
    },
  };
}
