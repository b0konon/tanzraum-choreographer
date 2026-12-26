import { tr } from "./i18n";
import { nudge } from "./Dialogs";
import { end, fineClock, useEditor } from "./editor";
import type { ReactNode } from "react";
import { Button } from "./shared";

/** What the field shows, and the exact time behind it. */
export type TimeEntry = { text: string; value: number };

export const showTime = (t: number) => fineClock(t, 2).replace(/0$/, "");
export const entry = (value: number): TimeEntry => ({
  text: showTime(value),
  value,
});

/** Reads 1:23.4 or plain seconds, with a point or a comma. */
export function parseTime(text: string) {
  const match = text
    .trim()
    .replace(",", ".")
    .match(/^(?:(\d+):)?(\d+\.?\d*|\.\d+)$/);
  if (!match) return NaN;
  const seconds = Number(match[2]);
  if (match[1] === undefined) return seconds;
  return seconds < 60 ? Number(match[1]) * 60 + seconds : NaN;
}

/** Says what is wrong with a typed time. */
export function timeProblem(value: number, total: number, saved?: number) {
  if (!Number.isFinite(value))
    return tr("Enter a time like 1:23.4, or seconds like 83.4.");
  // Times left beyond a shortened routine stay until they are changed.
  if (value > total && value !== saved)
    return tr("The timeline ends at {0}.", showTime(total));
  return null;
}

/** A moment of the song to type, step by tenths or take from the playhead. */
export function SongTimeField({
  id,
  label,
  value: { text, value },
  problem,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: TimeEntry;
  problem?: string;
  onChange: (value: TimeEntry) => void;
  /** Another way to choose the time, below it. */
  children?: ReactNode;
}) {
  const total = useEditor(end),
    time = useEditor((s) => s.time);
  const step = (by: number) => {
    if (Number.isFinite(value))
      onChange(entry(Number(nudge(String(value), by, "0", String(total)))));
  };
  return (
    <div className="field songTime">
      <label htmlFor={id}>{label}</label>
      <div className="stepper">
        <Button
          aria-label={tr("Decrease {0} by 0.1", label)}
          onClick={() => step(-0.1)}
        >
          −
        </Button>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          {...(problem && {
            "aria-invalid": true,
            "aria-describedby": id + "Problem",
          })}
          onChange={({ target }) =>
            onChange({ text: target.value, value: parseTime(target.value) })
          }
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            step(e.key === "ArrowUp" ? 0.1 : -0.1);
          }}
        />
        <Button
          aria-label={tr("Increase {0} by 0.1", label)}
          onClick={() => step(0.1)}
        >
          +
        </Button>
      </div>
      <div className="ways">
        {children}
        <Button
          className="soft"
          aria-label={tr(
            "Set {0} to the playhead, {1}",
            label,
            fineClock(time),
          )}
          onClick={() => onChange(entry(time))}
        >
          {tr("Use playhead")}
        </Button>
      </div>
      {problem && (
        <p className="problem" id={id + "Problem"} role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
