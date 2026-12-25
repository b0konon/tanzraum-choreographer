import type { Routine } from "./model";
import { Button } from "./shared";

export type BatchPhase = "idle" | "running" | "cancelled" | "failed" | "done";

const sheets = (count: number) => `${count} cue sheet${count === 1 ? "" : "s"}`;

/** Roster positions that get a cue sheet, in roster order. */
export const batchIndices = ({ dancers }: Routine, skipped: number[]) =>
  dancers.map((_, i) => i).filter((i) => !skipped.includes(i));

export function batchStatus(
  phase: BatchPhase,
  count: number,
  size = 0,
  error = "",
) {
  if (!count) return "Choose at least one dancer.";
  if (phase === "running") return `Creating ${sheets(count)}…`;
  if (phase === "cancelled") return "Cancelled. No ZIP was created.";
  if (phase === "failed")
    return "No ZIP was created. " + (error || "Something went wrong.");
  if (phase === "done")
    return `${sheets(count)}. Music is never included. · ${Math.ceil(size / 1024).toLocaleString()} KB`;
  return `Ready to create ${sheets(count)}. Music is never included.`;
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
      <legend>Dancers</legend>
      <div className="batchTools">
        <span id="batchCount" aria-live="polite">
          {batchIndices(data, skipped).length} of {dancers.length} selected
        </span>
        {/* Both stay enabled so that neither loses focus when it is used. */}
        <Button id="batchAll" onClick={() => onChange([])}>
          Select all
        </Button>
        <Button id="batchNone" onClick={() => onChange(dancers.map((_, i) => i))}>
          Clear
        </Button>
      </div>
      <ul>
        {dancers.map(({ name, color }, i) => (
          <li key={i}>
            <label>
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
              <i style={{ background: color }} aria-hidden />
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
  label = "Cue sheets created",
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
  const text = `${format(completed)} of ${format(total)}`;
  return (
    <div className="batchProgress">
      <progress
        aria-label={label}
        aria-valuetext={text}
        value={completed}
        max={total}
      />
      <span aria-hidden>{text}</span>
      <Button id="cancelExport" symbol="x" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
