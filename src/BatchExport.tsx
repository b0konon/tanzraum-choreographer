import { language, tr, quantity } from "./i18n";
import type { Routine } from "./model";
import { Avatar, Button } from "./shared";

export type BatchPhase = "idle" | "running" | "cancelled" | "failed" | "done";

const sheets = (count: number) => quantity(count, "cue sheet");

/** Roster positions that get a cue sheet, in roster order. */
export const batchIndices = ({ dancers }: Routine, skipped: number[]) =>
  dancers.map((_, i) => i).filter((i) => !skipped.includes(i));

export function batchStatus(
  phase: BatchPhase,
  count: number,
  size = 0,
  error = "",
) {
  if (!count) return tr("Choose at least one dancer.");
  if (phase === "running") return tr("Creating {0}…", sheets(count));
  if (phase === "cancelled") return tr("Cancelled. No ZIP was created.");
  if (phase === "failed")
    return (
      tr("No ZIP was created.") + " " + (error || tr("Something went wrong."))
    );
  if (phase === "done")
    return tr(
      "{0}. Music is never included. · {1} KB",
      sheets(count),
      Math.ceil(size / 1024).toLocaleString(language),
    );
  return tr("Ready to create {0}. Music is never included.", sheets(count));
}

/** Chooses who gets a cue sheet. Everyone does until they are skipped. */
export function BatchRoster({
  data,
  skipped,
  onChange,
}: {
  data: Routine;
  skipped: number[];
  onChange: (skipped: number[]) => void;
}) {
  const { dancers } = data;
  return (
    <fieldset className="batchRoster" aria-describedby="batchCount">
      <legend>{tr("Dancers")}</legend>
      <div className="batchTools">
        <span id="batchCount" aria-live="polite">
          {batchIndices(data, skipped).length}
          {" " + tr("of") + " "}
          {dancers.length}
          {" " + tr("selected")}
        </span>
        {/* Both stay enabled so that neither loses focus when it is used. */}
        <Button id="batchAll" className="soft" onClick={() => onChange([])}>
          {tr("Select all")}
        </Button>
        <Button
          id="batchNone"
          className="soft"
          onClick={() => onChange(dancers.map((_, i) => i))}
        >
          {tr("Clear")}
        </Button>
      </div>
      <ul className="rows people">
        {dancers.map(({ name, color }, i) => (
          <li key={i}>
            <label className="pick">
              <input
                type="checkbox"
                value={i}
                checked={!skipped.includes(i)}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? skipped.filter((other) => other !== i)
                      : [...skipped, i],
                  )
                }
              />
              <Avatar name={name} color={color} />
              <span>
                {i + 1}. {name}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

export function BatchProgress({
  label = tr("Cue sheets created"),
  format = String,
  completed,
  total,
  onCancel,
}: {
  label?: string;
  format?: (value: number) => string;
  completed: number;
  total: number;
  onCancel: () => void;
}) {
  const text = tr("{0} of {1}", format(completed), format(total));
  return (
    <div className="batchProgress">
      <progress
        aria-label={label}
        aria-valuetext={text}
        value={completed}
        max={total}
      />
      <span aria-hidden>{text}</span>
      <Button id="cancelExport" className="soft" onClick={onCancel}>
        {tr("Cancel")}
      </Button>
    </div>
  );
}
