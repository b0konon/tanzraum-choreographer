import { tr } from "./i18n";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { edit, get, open, seek, useEditor } from "./editor";
import type { Formation, Routine } from "./model";
import { planRipple, type RippleOrder } from "./ripple";
import { Leave, MainAction, SheetBar } from "./Modal";
import { Button } from "./shared";
import { setTiming } from "./timing";
import { seconds } from "./timingEditing";
import "./ripple.css";

const orders = (): [RippleOrder, string][] => [
  ["left", tr("Left to right")],
  ["right", tr("Right to left")],
  ["front", tr("Front to back")],
  ["back", tr("Back to front")],
  ["selection", tr("In the order selected")],
];

const magnitude = (value: number) => 10 ** Math.floor(Math.log10(value));

// A slider range that ends on a readable number no longer than the limit.
// Long travel gets tenths of a second. Short travel and big groups get finer
// steps, so there is always a choice to make.
export function delayRange(maxDelay: number) {
  const step = Math.min(0.1, magnitude(maxDelay) / 10),
    digits = Math.max(1, Math.round(-Math.log10(step)));
  const round = (steps: number) => Number((steps * step).toFixed(digits));
  const steps = Math.floor(maxDelay / step),
    max = round(steps) > maxDelay ? round(steps - 1) : round(steps);
  return { step: Number(step.toFixed(digits)), max };
}

// Half a second, or less so everyone keeps at least half the travel time.
export function defaultDelay(maxDelay: number) {
  const target = Math.min(0.5, maxDelay / 2);
  return Number(
    (Math.floor(target / magnitude(target)) * magnitude(target)).toPrecision(1),
  );
}

// Departures a few milliseconds apart still need different labels.
const precise = (value: number, delay: number) =>
  delay < 0.1
    ? Number(value.toFixed(1 - Math.floor(Math.log10(delay)))) + " s"
    : seconds(value);

export function applyRipple(
  form: Formation,
  { ids, timings }: Pick<ReturnType<typeof planRipple>, "ids" | "timings">,
) {
  timings.forEach((timing, k) => setTiming(form, [ids[k]], timing));
}

export function RippleForm({
  form,
  next,
  ids,
  dancers,
  onClose,
}: {
  form: Formation;
  next?: Formation;
  ids: number[]; // In the order they were selected.
  dancers: Routine["dancers"];
  onClose: () => void;
}) {
  const [order, sort] = useState<RippleOrder>("left"),
    [typed, type] = useState<string | null>(null);
  const { travel } = form;
  // The limit depends on who moves, not on the delay asked for.
  const { maxDelay, ids: movers } = planRipple(form, next, ids, order, 0.1);
  const ready = movers.length > 1 && maxDelay > 0;
  const range = ready ? delayRange(maxDelay) : null;
  const text = typed ?? (ready ? String(defaultDelay(maxDelay)) : "0.1"),
    delay = text.trim() ? Number(text) : NaN;
  const plan = planRipple(form, next, ids, order, delay);
  const valid = !plan.error && plan.timings.length > 0;
  const skipped = next && travel ? ids.length - movers.length : 0;
  function apply() {
    onClose();
    const same = plan.timings.every(([start, end], k) => {
      const [a, b] = form.timings?.[plan.ids[k]] ?? [0, 1];
      return a === start && b === end;
    });
    if (same) return;
    // Stay at the inspected moment, as other timing edits do.
    const { time } = get();
    edit((d, i) => applyRipple(d.forms[i], plan));
    seek(time);
  }
  return (
    <form
      className="sheetForm"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) apply();
      }}
    >
      <SheetBar
        id="rippleHeading"
        title={`${tr("Ripple ·")} ${ids.length} ${tr("selected")}`}
        out={<Leave onClick={onClose}>{tr("Cancel")}</Leave>}
      >
        <MainAction disabled={!valid}>{tr("Apply")}</MainAction>
      </SheetBar>
      <div className="sheetBody rippleBody">
        <div className="part">
          <p className="hint">
            {tr(
              "Dancers leave one after another and each move for the same time.",
            )}
          </p>
          {range && (
            <>
              <div
                className="rippleOrders"
                role="group"
                aria-label={tr("Who leaves first")}
              >
                {orders().map(([value, label]) => (
                  <Button
                    key={value}
                    data-order={value}
                    aria-pressed={order === value}
                    onClick={() => sort(value)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div className="rows field">
                <label htmlFor="rippleDelay">
                  {tr("Seconds between departures")}
                </label>
                <input
                  id="rippleSlider"
                  type="range"
                  aria-label={tr("Seconds between departures")}
                  min={range.step}
                  max={range.max}
                  step={range.step}
                  value={Number.isFinite(delay) ? delay : range.step}
                  onChange={(e) => type(e.target.value)}
                />
                <input
                  id="rippleDelay"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={range.max}
                  step="any"
                  value={text}
                  aria-invalid={!valid}
                  aria-describedby="rippleStatus"
                  onChange={(e) => type(e.target.value)}
                />
              </div>
            </>
          )}
          <div id="rippleStatus" aria-live="polite">
            {plan.error ? (
              <p className="problem rippleError">{plan.error}</p>
            ) : (
              <p className="hint">
                {movers.length}
                {" " + tr("dancers move for")}{" "}
                {precise(travel - (movers.length - 1) * delay, delay)}
                {" " + tr("each, within") + " "}
                {seconds(travel)}
                {" " + tr("of travel. This replaces any timing they have.")}
              </p>
            )}
            {skipped > 0 && (
              <p className="hint" id="rippleSkipped">
                {skipped}
                {" " + tr("skipped. No move onstage to time.")}
              </p>
            )}
          </div>
          {next && !travel && (
            <Button
              className="rows"
              onClick={() => {
                onClose();
                open("edit");
              }}
            >
              {tr("Set travel time")}
            </Button>
          )}
        </div>
        {valid && (
          // Focusable, so a long list scrolls from the keyboard.
          <div
            className="ripplePreview rows"
            role="region"
            aria-label={tr("Ripple preview")}
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">{tr("Dancer")}</th>
                  <td />
                  <th scope="col">{tr("Leaves")}</th>
                  <th scope="col">{tr("Arrives")}</th>
                </tr>
              </thead>
              <tbody>
                {plan.ids.map((i, k) => {
                  const [start, end] = plan.timings[k];
                  return (
                    <tr key={i}>
                      <th scope="row">{dancers[i].name}</th>
                      <td className="rippleTrack" aria-hidden="true">
                        <i>
                          <b
                            style={{
                              left: start * 100 + "%",
                              width: (end - start) * 100 + "%",
                              background: dancers[i].color,
                            }}
                          />
                        </i>
                      </td>
                      <td>{precise(start * travel, delay)}</td>
                      <td>{precise(end * travel, delay)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </form>
  );
}

export function RipplePicker({
  form,
  ids,
  disabled,
}: {
  form: Formation;
  ids: number[];
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, show] = useState(false);
  const data = useEditor((s) => s.data);
  useLayoutEffect(() => {
    if (shown) dialog.current?.showModal();
  }, [shown]);
  return (
    <>
      <Button
        id="ripple"
        title={tr("Stagger when the selected dancers leave")}
        disabled={disabled}
        onClick={() => show(true)}
      >
        {tr("Ripple")}
      </Button>
      {/* Outside the toolbar, whose styles would reach its buttons. */}
      {shown &&
        createPortal(
          <dialog
            ref={dialog}
            id="rippleDialog"
            aria-labelledby="rippleHeading"
            onKeyDown={(e) => e.stopPropagation()}
            onClose={() => show(false)}
          >
            <RippleForm
              form={form}
              next={data.forms[data.forms.indexOf(form) + 1]}
              ids={ids}
              dancers={data.dancers}
              onClose={() => dialog.current?.close()}
            />
          </dialog>,
          document.body,
        )}
    </>
  );
}
