import { language, tr, quantity } from "./i18n";
import {
  useRef,
  useEffect,
  useState,
  type PointerEvent,
  type KeyboardEvent as KeyPress,
} from "react";
import {
  capture,
  guardTouches,
  lostOwnCapture,
  pressOf,
  replaces,
  type Press,
} from "./pointers";
import { Button, Icon, type SymbolName } from "./shared";
import { edit, open, select, set, clamp, useEditor } from "./editor";
import {
  movable,
  nudgePoints,
  onStage,
  unlocked,
  setLocked,
  setFacing,
  arrange,
  cycle,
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
import { GroupPicker } from "./GroupTools";
import { RipplePicker } from "./RippleTools";
import "./group-tools.css";

type Gesture = Press & {
  marker: number | null;
  origin: Point;
  current?: Point;
  startX: number;
  startY: number;
  add: boolean;
};
// Elsewhere on the floor a touch still scrolls and zooms the page.
const guardFloor = guardTouches(".person, #floor.selecting");
const toggle = (ids: number[], i: number) =>
  ids.includes(i) ? ids.filter((k) => k !== i) : [...ids, i];
const position = (e: PointerEvent<HTMLDivElement>): Point => {
  const r = e.currentTarget.getBoundingClientRect();
  return [
    ((e.clientX - r.left) * 100) / r.width,
    ((e.clientY - r.top) * 100) / r.height,
  ];
};
const commands = (): [Operation, SymbolName, string, string][] => [
  ["swap", "arrow-left-right", tr("Swap"), tr("Swap positions")],
  ["row", "align-vertical-justify-center", tr("Row"), tr("Align in a row")],
  [
    "column",
    "align-horizontal-justify-center",
    tr("Column"),
    tr("Align in a column"),
  ],
  [
    "spaceX",
    "align-horizontal-space-between",
    tr("Space X"),
    tr("Space evenly across"),
  ],
  [
    "spaceY",
    "align-vertical-space-between",
    tr("Space Y"),
    tr("Space evenly vertically"),
  ],
];

export const facingLabels = {
  get 0() {
    return tr("upstage");
  },
  get 45() {
    return tr("upstage right on screen");
  },
  get 90() {
    return tr("screen right");
  },
  get 135() {
    return tr("downstage right on screen");
  },
  get 180() {
    return tr("the audience");
  },
  get 225() {
    return tr("downstage left on screen");
  },
  get 270() {
    return tr("screen left");
  },
  get 315() {
    return tr("upstage left on screen");
  },
};

const compass: Facing[] = [315, 0, 45, 270, null, 90, 225, 180, 135];

function FacingPicker({
  form,
  ids,
  disabled,
}: {
  form: Formation;
  ids: number[];
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button disabled={disabled} onClick={() => dialog.current?.showModal()}>
        {tr("Facing")}
      </Button>
      <dialog
        ref={dialog}
        className="picker facingPicker"
        aria-label={tr("Set facing direction")}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <strong>
          {tr("Facing ·") + " "}
          {ids.length}
          {" " + tr("selected")}
        </strong>
        <div className="compass">
          {compass.map((value) => {
            const label =
              value === null
                ? tr("Clear facing")
                : tr("Face") + " " + facingLabels[value];
            const current = ids.every(
              (i) => (form.facing?.[i] ?? null) === value,
            );
            return (
              <Button
                key={label}
                title={label}
                aria-label={label}
                aria-pressed={current}
                onClick={() => {
                  dialog.current?.close();
                  if (!current)
                    edit((d, i) => setFacing(d.forms[i], ids, value));
                }}
              >
                {value === null ? (
                  tr("Clear")
                ) : (
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      d="M12 21V3M4 11l8-8 8 8"
                      transform={`rotate(${value} 12 12)`}
                      stroke="currentColor"
                      strokeWidth="2"
                      fill="none"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </Button>
            );
          })}
        </div>
        {tr("Audience")}
        <Button onClick={() => dialog.current?.close()}>{tr("Cancel")}</Button>
      </dialog>
    </>
  );
}

const places = (): [Wing, SymbolName, string][] => [
  ["left", "arrow-left-to-line", tr("Left wing")],
  [null, "square", tr("On stage")],
  ["right", "arrow-right-to-line", tr("Right wing")],
];

export function WingPicker({
  form,
  ids,
  disabled,
}: {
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
        title={
          free.length
            ? tr("Send to a wing or return")
            : tr("Unlock to send to a wing")
        }
        disabled={disabled || !free.length}
        onClick={() => dialog.current?.showModal()}
      >
        {tr("Wings")}
      </Button>
      <dialog
        ref={dialog}
        className="picker wingPicker"
        aria-label={tr("Send dancers to a wing")}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <strong>
          {tr("Wings ·") + " "}
          {free.length}
          {" " + tr("selected")}
        </strong>
        <div className="places">
          {places().map(([wing, symbol, label]) => {
            const current = free.every(
              (i) => (form.wings?.[i] ?? null) === wing,
            );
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
          {tr(
            "Left and right as seen from the audience. Dancers return to the spot they left.",
          )}
          {pinned > 0 && " " + tr("{0} locked and staying put.", pinned)}
        </p>
        <Button onClick={() => dialog.current?.close()}>{tr("Cancel")}</Button>
      </dialog>
    </>
  );
}

const percent = (scale: number) => Math.round(scale * 100);
const axes = () =>
  [
    ["both", tr("Both"), tr("Width and depth together")],
    ["x", tr("Width"), tr("Width, across the stage")],
    ["y", tr("Depth"), tr("Depth, front to back")],
  ] as const;

export function StretchControls({
  transform,
  onChange,
}: {
  transform: Transform;
  onChange: (next: Transform) => void;
}) {
  const [axis, pick] = useState<ReturnType<typeof axes>[number][0]>("both");
  const { scaleX, scaleY } = transform;
  const width = percent(scaleX),
    depth = percent(scaleY);
  return (
    <>
      <div
        className="segments"
        role="group"
        aria-label={tr("Stretch direction")}
      >
        {axes().map(([value, text, label]) => (
          <Button
            key={value}
            data-axis={value}
            title={label}
            aria-pressed={axis === value}
            onClick={() => pick(value)}
          >
            {text}
          </Button>
        ))}
      </div>
      <input
        type="range"
        min="25"
        max="300"
        step="5"
        aria-label={
          { both: tr("Width and depth"), x: tr("Width"), y: tr("Depth") }[
            axis
          ] +
          " " +
          tr("in percent")
        }
        value={axis === "y" ? depth : width}
        onChange={(e) => {
          const scale = e.target.valueAsNumber / 100;
          onChange({
            ...transform,
            scaleX: axis === "y" ? scaleX : scale,
            scaleY: axis === "x" ? scaleY : scale,
          });
        }}
      />
      <output>
        {axis === "both" && width !== depth
          ? `${width} × ${depth}%`
          : `${axis === "y" ? depth : width}%`}
      </output>
    </>
  );
}

function RotateControls({
  transform,
  onChange,
}: {
  transform: Transform;
  onChange: (next: Transform) => void;
}) {
  return (
    <>
      <Button
        title={tr("Mirror left to right")}
        aria-label={tr("Mirror left to right")}
        symbol="flip-vertical-2"
        aria-pressed={transform.flipX}
        onClick={() => onChange({ ...transform, flipX: !transform.flipX })}
      />
      <Button
        title={tr("Mirror front to back")}
        aria-label={tr("Mirror front to back")}
        symbol="flip-horizontal-2"
        aria-pressed={transform.flipY}
        onClick={() => onChange({ ...transform, flipY: !transform.flipY })}
      />
      <Button
        title={tr("Rotate 90° counterclockwise")}
        symbol="rotate-ccw"
        onClick={() =>
          onChange({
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
        aria-label={tr("Rotation in degrees")}
        value={transform.angle}
        onChange={(e) =>
          onChange({ ...transform, angle: e.target.valueAsNumber })
        }
      />
      <output>{transform.angle}°</output>
      <Button
        title={tr("Rotate 90° clockwise")}
        symbol="rotate-cw"
        onClick={() =>
          onChange({
            ...transform,
            angle:
              transform.angle > 90
                ? transform.angle - 270
                : transform.angle + 90,
          })
        }
      />
    </>
  );
}

// Give a more specific hint when enlarging the selection.
const stretched = ({ scaleX, scaleY }: Transform) => scaleX > 1 || scaleY > 1;

export function TransformBar({
  transform,
  outside,
  onChange,
  onCancel,
  onApply,
}: {
  transform: Transform;
  outside: boolean;
  onChange: (next: Transform) => void;
  onCancel: () => void;
  onApply: () => void;
}) {
  const [stretching, show] = useState(false);
  const Controls = stretching ? StretchControls : RotateControls;
  return (
    <div className="transformBar" role="group" aria-label={tr("Transform")}>
      <div className="segments" role="group" aria-label={tr("Transform tools")}>
        <Button aria-pressed={!stretching} onClick={() => show(false)}>
          {tr("Rotate")}
        </Button>
        <Button aria-pressed={stretching} onClick={() => show(true)}>
          {tr("Stretch")}
        </Button>
      </div>
      <div className="transformControls">
        <Controls transform={transform} onChange={onChange} />
      </div>
      <Button onClick={onCancel}>{tr("Cancel")}</Button>
      <Button className="primary" disabled={outside} onClick={onApply}>
        {tr("Apply")}
      </Button>
      {outside && stretched(transform) && (
        <div className="outsideStage" role="alert">
          {tr("Outside stage · Try a smaller size")}
        </div>
      )}
    </div>
  );
}

export function CycleBar({
  names,
  steps,
  onTurn,
  onCancel,
  onApply,
}: {
  names: string[]; // In cycling order.
  steps: number; // Positive is forward.
  onTurn: (steps: number) => void;
  onCancel: () => void;
  onApply: () => void;
}) {
  const order = [...names, names[0]].join(" → ");
  const spots = Math.abs(steps);
  // A full round puts everyone back where they started.
  const turn = (by: number) => onTurn((steps + by) % names.length);
  return (
    <div
      className="transformBar"
      role="group"
      aria-label={tr("Cycle positions")}
    >
      <div className="transformControls">
        <Button
          title={tr("Everyone takes the previous dancer's spot")}
          symbol="chevron-left"
          onClick={() => turn(-1)}
        >
          {tr("Back")}
        </Button>
        <div className="cycleStatus">
          <strong aria-live="polite">
            {spots
              ? quantity(spots, "spot") +
                " " +
                tr(steps > 0 ? "forward" : "back")
              : tr("Cycle {0} dancers", names.length)}
          </strong>
          <span title={order}>{order}</span>
        </div>
        <Button
          title={tr("Everyone takes the next dancer's spot")}
          onClick={() => turn(1)}
        >
          {tr("Forward")}
          <Icon name="chevron-right" />
        </Button>
      </div>
      <Button onClick={onCancel}>{tr("Cancel")}</Button>
      <Button className="primary" disabled={!spots} onClick={onApply}>
        {tr("Apply")}
      </Button>
    </div>
  );
}

export function useSelection(
  form: Formation,
  stage: Stage,
  snap: number,
  onTiming: (i: number) => void,
  duringTravel?: (marker: number | null) => void,
) {
  const { points } = form;
  const [announcement, announce] = useState("");
  const [transform, change] = useState<Transform | null>(null);
  const [steps, turn] = useState<number | null>(null);
  const previewing = transform !== null || steps !== null;
  const [ids, choose] = useState<number[] | null>(null);
  const [drag, gesture] = useState<Gesture | null>(null);
  const index = useEditor((s) => s.index),
    playing = useEditor((s) => s.playing),
    panel = useEditor((s) => s.panel),
    // Another formation takes the same place when one is deleted.
    count = useEditor((s) => s.data.forms.length),
    dancers = useEditor((s) => s.data.dancers);
  const stop = () => {
    change(null);
    turn(null);
  };
  useEffect(stop, [points]);
  const active = ids !== null;
  const all = onStage(form);
  const exit = () => {
    stop();
    choose(null);
    gesture(null);
  };
  useEffect(() => {
    exit();
  }, [index, count, points.length, panel]);
  useEffect(() => {
    if (playing) exit();
  }, [playing]);
  useEffect(() => {
    if (panel !== null) return;
    function keys(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        (e.target instanceof Element &&
          e.target.closest(
            "dialog, input, select, textarea, [contenteditable=true]",
          ))
      )
        return;
      if (e.key === "Escape") {
        if (previewing) stop();
        else exit();
      }
      if (previewing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        select(index);
        choose(onStage(form));
      }
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [index, form, panel, previewing]);

  const selected = ids?.filter((i) => i < points.length) ?? [];
  const free = movable(form, selected),
    unpinned = unlocked(form, selected);
  const waiting = unpinned.filter((i) => form.wings?.[i]);
  const fixed = (i: number) => !movable(form, [i]).length;
  const transformed = transform
    ? transformGroup(points, free, stage, transform)
    : steps !== null
      ? cycle(points, free, steps)
      : points;
  let visible = selected,
    preview = transformed ?? points,
    box =
      steps !== null && transformed ? (
        <div className="cycleOrder">
          {free.map((i, k) => (
            <b
              key={i}
              style={{
                left: transformed[i][0] + "%",
                top: transformed[i][1] + "%",
              }}
            >
              {k + 1}
            </b>
          ))}
        </div>
      ) : null;
  if (drag?.current) {
    const [x, y] = drag.origin,
      [a, b] = drag.current;
    if (drag.marker === null) {
      const inside = onStage(form, inBox(points, drag.origin, drag.current));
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
  function nudge(e: KeyPress<HTMLButtonElement>, i: number) {
    if (
      !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    if (previewing || drag || playing) return;
    if (duringTravel) return duringTravel(i);
    if (fixed(i)) {
      announce(dancers[i].name + tr(", position locked"));
      return;
    }
    const next = nudgePoints(
      form,
      selected.includes(i) ? selected : [i],
      i,
      stage,
      e.key,
      snap,
      e.shiftKey,
    );
    commit(next);
    const [x, y] = next[i];
    const format = (n: number) =>
      n.toLocaleString(language, { maximumFractionDigits: 2 });
    announce(
      tr(
        "{0}, {1} m from left, {2} m from front",
        dancers[i].name,
        format((x * stage.width) / 100),
        format(((100 - y) * stage.depth) / 100),
      ),
    );
  }
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (previewing || e.button !== 0) return;
    if (drag) {
      if (!replaces(e, drag)) return;
      gesture(null);
    }
    const target = (e.target as Element).closest<HTMLElement>(".person");
    const marker = target ? Number(target.dataset.index) : null;
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    if (marker === null && !active && !add && e.pointerType !== "mouse") return;
    if ((active || add) && !duringTravel) select(index);
    else set({ playing: false });
    if (add && !active) choose([]);
    capture(e.currentTarget, e.pointerId);
    gesture({
      ...pressOf(e),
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
      if (duringTravel) {
        gesture(null);
        duringTravel(drag.marker);
        return;
      }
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
    <TransformBar
      transform={transform}
      outside={!transformed}
      onChange={change}
      onCancel={stop}
      onApply={() => {
        if (transformed) commit(transformed);
        stop();
      }}
    />
  ) : steps !== null ? (
    <CycleBar
      names={free.map((i) => dancers[i].name)}
      steps={steps}
      onTurn={turn}
      onCancel={stop}
      onApply={() => {
        commit(preview);
        stop();
      }}
    />
  ) : active ? (
    <div
      className="selectionBar"
      role="group"
      aria-label={tr("Selection tools")}
    >
      <strong aria-live="polite">
        {visible.length}
        <span>{" " + tr("selected")}</span>
      </strong>
      <GroupPicker
        form={form}
        ids={selected}
        disabled={!!drag}
        onRecall={(members) => {
          // Only the selection changes. Position tools still skip dancers
          // who are locked or waiting in a wing here.
          select(index);
          set({ highlight: [] });
          choose(members);
        }}
      />
      <div className="groupActions">
        <Button
          onClick={() => choose(all)}
          title={tr("Select everyone on stage")}
          disabled={
            selected.length === all.length &&
            !selected.some((i) => form.wings?.[i])
          }
        >
          {tr("All")}
        </Button>
        <Button onClick={() => choose([])} disabled={!selected.length}>
          {tr("Clear")}
        </Button>
        {selected.length > 0 && (
          <FacingPicker form={form} ids={selected} disabled={!!drag} />
        )}
        {selected.length > 0 && (
          <Button
            disabled={!!drag}
            title={
              unpinned.length
                ? tr("Lock selected positions")
                : tr("Unlock selected positions")
            }
            onClick={() =>
              edit((d, i) =>
                setLocked(d.forms[i], selected, unpinned.length > 0),
              )
            }
          >
            {unpinned.length ? tr("Lock") : tr("Unlock")}
          </Button>
        )}
        {selected.length > 0 && (
          <WingPicker form={form} ids={selected} disabled={!!drag} />
        )}
        {waiting.length > 0 && (
          <Button
            id="returnDancers"
            title={tr("Return waiting dancers to the stage")}
            disabled={!!drag}
            onClick={() => edit((d, i) => setWing(d.forms[i], waiting, null))}
          >
            {tr("Return")}
          </Button>
        )}
        {selected.length === 1 && (
          <Button
            id="dancerTiming"
            title={tr("Set when this dancer moves")}
            disabled={!!drag}
            onClick={() => {
              exit();
              onTiming(selected[0]);
            }}
          >
            {tr("Timing")}
          </Button>
        )}
        {selected.length >= 2 && (
          <RipplePicker form={form} ids={selected} disabled={!!drag} />
        )}
        {free.length >= 2 && (
          <Button
            title={tr("Rotate, mirror and stretch")}
            aria-label={tr("Transform: rotate, mirror and stretch")}
            symbol="rotate-cw"
            onClick={() => {
              select(index);
              change(identity);
            }}
          >
            <span>{tr("Transform")}</span>
          </Button>
        )}
        {free.length >= 3 && (
          <Button
            id="cycle"
            title={tr("Cycle positions in the order selected")}
            aria-label={tr("Cycle positions")}
            symbol="cycle-positions"
            onClick={() => {
              select(index);
              turn(0);
            }}
          >
            <span>{tr("Cycle")}</span>
          </Button>
        )}
        {!selected.length && (
          <span className="selectHint">{tr("Tap dancers or drag a box")}</span>
        )}
        {free.length >= 2 &&
          commands().map(([operation, symbol, text, label]) => {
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
        {tr("Done")}
      </Button>
    </div>
  ) : null;
  return {
    toolbar,
    announcement,
    nudge,
    transforming: previewing,
    outside: !transformed && !!transform && !stretched(transform),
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
      if (previewing || drag) return;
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
      !previewing && (active ? choose(toggle(selected, i)) : open(i)),
    events: {
      ref: guardFloor,
      onPointerDown: begin,
      onPointerMove: move,
      onPointerUp: finish,
      onPointerCancel: cancel,
      onLostPointerCapture: (e: PointerEvent<HTMLDivElement>) => {
        if (lostOwnCapture(e)) cancel(e);
      },
    },
  };
}
