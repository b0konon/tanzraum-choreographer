import { tr } from "./i18n";
import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { clamp, set, useEditor } from "./editor";
import { metric, stageSettings } from "./formations";
import type { Obstacle, Stage } from "./model";
import {
  addObstacle,
  change,
  draftOf,
  fieldRange,
  kindNames,
  maxObstacles,
  measure,
  moveBy,
  resizeBy,
  sameObstacles,
  saveObstacles,
  step,
  unnamed,
  withField,
  type Corner,
  type Field,
} from "./obstacleEditing";
import { ObstacleLayer } from "./ObstacleLayer";
import {
  capture,
  guardDrag,
  lostOwnCapture,
  pressOf,
  replaces,
  type Press,
} from "./pointers";
import { Button, Icon, type SymbolName } from "./shared";
import { BackdropImage } from "./StageBackdrop";
import "./obstacle-editor.css";

const metres = (value: number) => String(Number(value.toFixed(2)));
const parse = (text: string) => {
  const value = text.trim().replace(",", ".");
  return /^(\d+\.?\d*|\.\d+)$/.test(value) ? Number(value) : NaN;
};
const sizeOf = (o: Obstacle, stage: Stage) => {
  const { width, depth } = measure(o, stage);
  return `${metres(width)} × ${metres(depth)} m`;
};

export function ObstacleButton({
  id = "obstacles",
  onOpen,
}: {
  id?: string;
  onOpen: (from: HTMLButtonElement) => void;
}) {
  const count = useEditor((s) => s.data.obstacles?.length ?? 0);
  return (
    <Button
      id={id}
      symbol="shapes"
      title={tr("Add or edit stage props and restricted zones")}
      aria-label={
        tr("Props and zones") + (count ? tr(", {0} on stage", count) : "")
      }
      aria-haspopup="dialog"
      onClick={(e) => onOpen(e.currentTarget)}
    >
      <span>{tr("Props & zones")}</span>
      {count > 0 && <small>{count}</small>}
    </Button>
  );
}

function MetreField({
  id,
  label,
  value,
  range: [min, max],
  onChange,
  onDone,
}: {
  id: string;
  label: string;
  value: number;
  range: [number, number];
  onChange: (value: number, typing: boolean) => void;
  onDone: () => void;
}) {
  // What was typed stays until the object changes some other way.
  const [typed, type] = useState<{ text: string; value: string } | null>(null);
  const text = typed?.value === metres(value) ? typed.text : metres(value);
  // The limits below are rounded, so they have to be accepted as shown.
  const valid = (n: number) => n > 0 && n >= min - 0.0051 && n <= max + 0.0051;
  const wrong = typed?.value === metres(value) && !valid(parse(text));
  const nudge = (by: number, typing: boolean) => {
    type(null);
    onChange(clamp(Number((value + by).toFixed(2)), min, max), typing);
  };
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="stepper">
        <Button
          aria-label={tr(
            "Decrease {0} by 0.1 metres",
            label.replace(" (m)", ""),
          )}
          onClick={() => nudge(-0.1, false)}
        >
          −
        </Button>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          value={text}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? id + "Problem" : undefined}
          onChange={(e) => {
            const n = parse(e.target.value);
            if (valid(n)) {
              const next = clamp(n, Math.min(min, n), max);
              type({ text: e.target.value, value: metres(next) });
              onChange(next, true);
            } else type({ text: e.target.value, value: metres(value) });
          }}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            nudge(e.key === "ArrowUp" ? 0.1 : -0.1, true);
          }}
          onBlur={() => {
            if (!wrong) type(null);
            onDone();
          }}
        />
        <Button
          aria-label={tr(
            "Increase {0} by 0.1 metres",
            label.replace(" (m)", ""),
          )}
          onClick={() => nudge(0.1, false)}
        >
          +
        </Button>
      </div>
      {wrong && (
        <p id={id + "Problem"} className="obstacleProblem" role="alert">
          {max - min < 0.01
            ? tr("Stays at {0} m, because it fills the stage.", metres(min))
            : tr("Enter {0} to {1} m.", metres(min), metres(max))}
        </p>
      )}
    </div>
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly (readonly [T, SymbolName, string])[];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <div className="obstacleChoice" role="group" aria-label={label}>
      {options.map(([option, symbol, text]) => (
        <Button
          key={option}
          data-value={option}
          symbol={symbol}
          aria-pressed={option === value}
          onClick={() => onPick(option)}
        >
          {text}
        </Button>
      ))}
    </div>
  );
}
const kinds = () =>
  [
    ["prop", "package", tr("Prop")],
    ["zone", "ban", tr("Restricted zone")],
  ] as const;
const shapes = () =>
  [
    ["rect", "square", tr("Rectangle")],
    ["ellipse", "circle", tr("Ellipse")],
  ] as const;
const fields = (): [Field, string][] => [
  ["width", tr("Width (m)")],
  ["depth", tr("Depth (m)")],
  ["left", tr("From left (m)")],
  ["front", tr("From front (m)")],
];

function Details({
  obstacle,
  stage,
  onChange,
  onDone,
  onRemove,
}: {
  obstacle: Obstacle;
  stage: Stage;
  /** The key groups typing in one field into a single undo step. */
  onChange: (next: Obstacle, key?: string) => void;
  onDone: () => void;
  onRemove: () => void;
}) {
  const { name, kind, shape } = obstacle,
    size = measure(obstacle, stage),
    blank = !name.trim();
  return (
    <div
      className="obstacleDetails"
      role="group"
      aria-label={tr("Selected object")}
    >
      <div>
        <label htmlFor="obstacleName">Name</label>
        <input
          id="obstacleName"
          maxLength={80}
          autoComplete="off"
          enterKeyHint="done"
          value={name}
          aria-invalid={blank || undefined}
          aria-describedby={blank ? "obstacleNameProblem" : undefined}
          onChange={(e) =>
            onChange({ ...obstacle, name: e.target.value }, "name")
          }
          onBlur={onDone}
        />
        {blank && (
          <p id="obstacleNameProblem" className="obstacleProblem" role="alert">
            {tr("Enter a name between 1 and 80 characters.")}
          </p>
        )}
      </div>
      <Choice
        label={tr("Kind")}
        options={kinds()}
        value={kind}
        onPick={(kind) => onChange({ ...obstacle, kind })}
      />
      <Choice
        label={tr("Shape")}
        options={shapes()}
        value={shape}
        onPick={(shape) => onChange({ ...obstacle, shape })}
      />
      <div className="obstacleFields">
        {fields().map(([field, label]) => (
          <MetreField
            key={field}
            id={"obstacle-" + field}
            label={label}
            value={size[field]}
            range={fieldRange(obstacle, stage, field)}
            onChange={(value, typing) =>
              onChange(
                withField(obstacle, stage, field, value),
                typing ? field : undefined,
              )
            }
            onDone={onDone}
          />
        ))}
      </div>
      <p className="hint">
        {tr("Position is measured to the object’s center.")}
      </p>
      <Button
        id="removeObstacle"
        className="danger"
        symbol="trash-2"
        onClick={onRemove}
      >
        {tr("Remove")}
      </Button>
    </div>
  );
}

type Drag = {
  pointer: Press;
  x: number;
  y: number;
  moved: boolean;
  corner?: Corner;
  from: Obstacle;
  next: Obstacle;
};
const corners: Corner[] = [
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 1 },
  { x: 1, y: 1 },
];

export function ObstacleDialog({
  opener,
  onClose,
}: {
  opener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index);
  const stage = stageSettings(data),
    form = data.forms[index];
  const [draft, write] = useState(() => draftOf(data.obstacles)),
    [chosen, choose] = useState(data.obstacles?.[0]?.id),
    [drag, gesture] = useState<Drag | null>(null),
    [asking, ask] = useState(false),
    [notice, notify] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    body = useRef<HTMLFormElement>(null),
    floor = useRef<HTMLDivElement>(null),
    chips = useRef<HTMLDivElement>(null),
    focusing = useRef("");
  const obstacles = drag
    ? draft.now.map((o) => (o.id === drag.next.id ? drag.next : o))
    : draft.now;
  const current = obstacles.find((o) => o.id === chosen),
    full = draft.now.length >= maxObstacles,
    changed = !sameObstacles(draft.now, data.obstacles ?? []);
  // Small objects stay within reach when they stand on a large one.
  const layers = [...draft.now]
    .sort((a, b) => b.width * b.height - a.width * a.height)
    .map((o) => o.id);

  useLayoutEffect(() => {
    set({ playing: false });
    dialog.current?.showModal();
  }, []);
  // Buttons come and go with the selection. Focus follows to what's next.
  useLayoutEffect(() => {
    if (!focusing.current) return;
    const target = body.current?.querySelector<HTMLElement>(focusing.current);
    focusing.current = "";
    target?.focus();
    if (target instanceof HTMLInputElement) target.select();
  });
  useLayoutEffect(() => {
    // Scrolls only the list, so the stage beside it stays put.
    const list = chips.current,
      chip = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!list || !chip) return;
    const over = chip.offsetTop + chip.offsetHeight - list.clientHeight;
    list.scrollTop = Math.min(chip.offsetTop, Math.max(list.scrollTop, over));
  }, [chosen]);

  function update(next: Obstacle, key?: string) {
    write((d) =>
      change(
        d,
        d.now.map((o) => (o.id === next.id ? next : o)),
        key && `${key}:${next.id}`,
      ),
    );
    notify("");
    ask(false);
  }
  const settle = () =>
    write((d) => (d.key === undefined ? d : { ...d, key: undefined }));
  function add(kind: Obstacle["kind"]) {
    const next = addObstacle(draft.now, kind, stage);
    write(change(draft, [...draft.now, next]));
    choose(next.id);
    notify(tr("Added “{0}”.", next.name));
    ask(false);
    // On touch, the keyboard would cover the stage.
    if (matchMedia("(pointer: fine)").matches)
      focusing.current = "#obstacleName";
  }
  function remove(gone: Obstacle) {
    const at = draft.now.findIndex((o) => o.id === gone.id),
      left = draft.now.filter((o) => o.id !== gone.id),
      next = left[Math.min(at, left.length - 1)];
    write(change(draft, left));
    choose(next?.id);
    notify(tr("Removed “{0}”.", gone.name.trim() || "unnamed"));
    ask(false);
    focusing.current = next
      ? '.obstacleList [aria-pressed="true"]'
      : `[data-add="${gone.kind}"]`;
  }
  function history(redo = false) {
    if (drag) return;
    const next = step(draft, redo);
    if (next === draft) return;
    write(next);
    // Show what came back, or something that is still there.
    const known = new Set(draft.now.map((o) => o.id)),
      back = next.now.find((o) => !known.has(o.id));
    if (back) choose(back.id);
    else if (!next.now.some((o) => o.id === chosen)) choose(next.now[0]?.id);
    notify(redo ? tr("Redone.") : tr("Undone."));
    ask(false);
  }
  function close() {
    dialog.current?.close();
  }
  function leave() {
    if (!changed) return close();
    ask(true);
    focusing.current = "#keepObstacles";
  }
  function save() {
    const nameless = unnamed(draft.now);
    if (nameless) {
      choose(nameless.id);
      focusing.current = "#obstacleName";
      ask(false);
      notify(tr("Every object needs a name."));
      return;
    }
    const wrong = body.current?.querySelector<HTMLElement>(
      '.obstacleDetails [aria-invalid="true"]',
    );
    if (wrong) return wrong.focus();
    saveObstacles(draft.now);
    close();
  }

  function grab(e: PointerEvent<HTMLElement>, o: Obstacle, corner?: Corner) {
    if (e.button !== 0 || (drag && !replaces(e, drag.pointer))) return;
    capture(e.currentTarget, e.pointerId);
    choose(o.id);
    const { clientX: x, clientY: y } = e;
    gesture({ pointer: pressOf(e), x, y, moved: false, corner, from: o, next: o });
  }
  function track(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointer.id) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y,
      moved = drag.moved || Math.hypot(dx, dy) > 4;
    // A tap that wobbles only selects.
    if (!moved) return;
    const r = floor.current!.getBoundingClientRect(),
      [mx, my] = metric([(dx * 100) / r.width, (dy * 100) / r.height], stage);
    gesture({
      ...drag,
      moved,
      next: drag.corner
        ? resizeBy(drag.from, stage, drag.corner, mx, my)
        : moveBy(drag.from, stage, mx, my),
    });
  }
  function drop(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointer.id) return;
    if (drag.moved) update(drag.next);
    gesture(null);
  }
  // Another finger coming and going leaves the drag alone.
  function cancel(e: PointerEvent) {
    if (drag?.pointer.id === e.pointerId) gesture(null);
  }
  const pointers = {
    onPointerMove: track,
    onPointerUp: drop,
    onPointerCancel: cancel,
    onLostPointerCapture: (e: PointerEvent) => {
      if (lostOwnCapture(e)) cancel(e);
    },
  };
  function keys(e: KeyboardEvent, o: Obstacle) {
    if (drag) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      return remove(o);
    }
    const by = e.shiftKey ? 0.5 : 0.1,
      { left, front } = measure(o, stage);
    const move = {
      ArrowLeft: ["left", left - by],
      ArrowRight: ["left", left + by],
      ArrowUp: ["front", front + by],
      ArrowDown: ["front", front - by],
    }[e.key] as [Field, number] | undefined;
    if (!move) return;
    e.preventDefault();
    choose(o.id);
    update(withField(o, stage, move[0], Number(move[1].toFixed(2))), "arrows");
  }
  const place = drag?.moved && measure(drag.next, stage);

  return (
    <dialog
      id="obstacleDialog"
      ref={dialog}
      aria-labelledby="obstacleHeading"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          // Handled here because a browser may ignore a second refusal to close.
          e.preventDefault();
          if (drag) gesture(null);
          else if (asking) ask(false);
          else leave();
        }
        if (
          (e.metaKey || e.ctrlKey) &&
          e.key.toLowerCase() === "z" &&
          !(e.target instanceof HTMLInputElement)
        ) {
          e.preventDefault();
          history(e.shiftKey);
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        leave();
      }}
      onClose={() => {
        onClose();
        opener.current?.focus();
      }}
    >
      <form
        ref={body}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="heading">
          <span id="obstacleHeading">{tr("Props & zones")}</span>
          <div className="space" />
          <Button
            id="undoObstacle"
            title={tr("Undo")}
            aria-label={tr("Undo")}
            symbol="undo-2"
            disabled={!draft.past.length}
            onClick={() => history()}
          />
          <Button
            id="redoObstacle"
            title={tr("Redo")}
            aria-label={tr("Redo")}
            symbol="redo-2"
            disabled={!draft.future.length}
            onClick={() => history(true)}
          />
          <Button
            id="closeObstacles"
            title={tr("Close")}
            aria-label={tr("Close")}
            symbol="x"
            onClick={leave}
          />
        </div>
        <div className="obstacleEditor">
          <div className="obstacleView">
            <div className="obstacleStageArea">
              <div
                className="obstacleStage"
                ref={floor}
                role="group"
                aria-label={tr(
                  "Stage, {0} by {1} metres, audience at the bottom",
                  stage.width,
                  stage.depth,
                )}
                style={{
                  width: `min(100cqw, ${(100 * stage.width) / stage.depth}cqh)`,
                  aspectRatio: `${stage.width} / ${stage.depth}`,
                }}
              >
                <BackdropImage background={data.background} />
                {/* The buttons on top name each object. */}
                <div aria-hidden>
                  <ObstacleLayer obstacles={obstacles} />
                </div>
                {form.points.map(([x, y], i) =>
                  form.wings?.[i] ? null : (
                    <i
                      key={i}
                      className="obstacleDancer"
                      aria-hidden
                      style={{
                        left: x + "%",
                        top: y + "%",
                        background: data.dancers[i].color,
                      }}
                    />
                  ),
                )}
                {obstacles.map((o) => (
                  <button
                    key={o.id}
                    ref={guardDrag}
                    type="button"
                    className={"obstacleTarget " + o.shape}
                    data-target={o.id}
                    aria-label={`${o.name.trim() || tr("Unnamed")}, ${kindNames[o.kind].toLowerCase()}, ${sizeOf(o, stage)}`}
                    aria-pressed={o.id === chosen}
                    aria-describedby="obstacleKeys"
                    style={{
                      left: o.x - o.width / 2 + "%",
                      top: o.y - o.height / 2 + "%",
                      width: o.width + "%",
                      height: o.height + "%",
                      zIndex: layers.indexOf(o.id) + 1,
                    }}
                    onClick={() => choose(o.id)}
                    onKeyDown={(e) => keys(e, o)}
                    onBlur={settle}
                    onPointerDown={(e) => grab(e, o)}
                    {...pointers}
                  />
                ))}
                {/* The size fields do the same with a keyboard. */}
                {current &&
                  corners.map((corner) => (
                    <i
                      key={`${corner.x}${corner.y}`}
                      ref={guardDrag}
                      className={
                        "obstacleGrip" +
                        (corner.x === corner.y ? " falling" : "")
                      }
                      aria-hidden
                      data-corner={`${corner.x},${corner.y}`}
                      style={{
                        left: `calc(${current.x + (corner.x * current.width) / 2}% + ${corner.x * 8}px)`,
                        top: `calc(${current.y + (corner.y * current.height) / 2}% + ${corner.y * 8}px)`,
                      }}
                      onPointerDown={(e) => grab(e, current, corner)}
                      {...pointers}
                    />
                  ))}
              </div>
            </div>
            <p className="obstacleReadout" id="obstacleKeys">
              {place ? (
                drag.corner ? (
                  sizeOf(drag.next, stage)
                ) : (
                  tr(
                    "{0} m from left · {1} m from front",
                    metres(place.left),
                    metres(place.front),
                  )
                )
              ) : draft.now.length ? (
                <>
                  {tr("Drag to move, drag a corner to resize.")}
                  <span>{" " + tr("Arrow keys move the focused object.")}</span>
                </>
              ) : (
                tr(
                  "{0} × {1} m · Audience at the bottom",
                  stage.width,
                  stage.depth,
                )
              )}
            </p>
          </div>
          <div className="obstaclePanel">
            <div className="obstacleAdd">
              <Button
                data-add="prop"
                symbol="plus"
                disabled={full}
                onClick={() => add("prop")}
              >
                {tr("Add prop")}
              </Button>
              <Button
                data-add="zone"
                symbol="plus"
                disabled={full}
                onClick={() => add("zone")}
              >
                {tr("Add zone")}
              </Button>
            </div>
            {full && (
              <p className="hint">
                {tr("A project holds up to") + " "}
                {maxObstacles}
                {" " + tr("objects. Remove one to add another.")}
              </p>
            )}
            {draft.now.length > 0 && (
              <div
                className="obstacleList"
                role="group"
                aria-label={tr("Objects on stage")}
                ref={chips}
              >
                {draft.now.map((o) => (
                  <Button
                    key={o.id}
                    aria-pressed={o.id === chosen}
                    onClick={() => choose(o.id)}
                  >
                    <Icon name={o.kind === "prop" ? "package" : "ban"} />
                    <span>{o.name.trim() || tr("Unnamed")}</span>
                  </Button>
                ))}
              </div>
            )}
            {current && (
              <Details
                key={current.id}
                obstacle={current}
                stage={stage}
                onChange={update}
                onDone={settle}
                onRemove={() => remove(current)}
              />
            )}
            <p className="hint">
              {draft.now.length
                ? ""
                : tr(
                    "Mark furniture, set pieces or areas dancers should stay out of.",
                  ) + " "}
              {tr(
                "Objects stay in place for the whole project, in every formation. They scale with the floor if you change the stage size. Warnings check the center of each dancer, so leave room for bodies.",
              )}
            </p>
          </div>
        </div>
        <div className="obstacleFoot">
          <p role="status">
            {asking ? tr("Discard your changes to props and zones?") : notice}
          </p>
          {asking ? (
            <>
              <Button
                key="keep"
                id="keepObstacles"
                onClick={() => {
                  ask(false);
                  focusing.current = "#saveObstacles";
                }}
              >
                {tr("Keep editing")}
              </Button>
              <Button
                key="discard"
                id="discardObstacles"
                className="danger"
                onClick={close}
              >
                {tr("Discard")}
              </Button>
            </>
          ) : (
            <>
              <Button key="cancel" id="cancelObstacles" onClick={close}>
                {tr("Cancel")}
              </Button>
              <button
                key="save"
                id="saveObstacles"
                className="primary"
                disabled={!changed}
              >
                {tr("Save")}
              </button>
            </>
          )}
        </div>
      </form>
    </dialog>
  );
}
