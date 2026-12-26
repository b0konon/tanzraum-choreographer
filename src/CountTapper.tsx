import { tr, quantity } from "./i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveCounts } from "./countActions";
import { nextCount } from "./counts";
import { end, fineClock, get, seek, set, useEditor } from "./editor";
import type { CountMarker, Routine } from "./model";
import { togglePlay } from "./rehearsal";
import { Leave, MainAction, SheetBar } from "./Modal";
import { Button } from "./shared";
import { showTime } from "./SongTime";

/** A tapped count that isn't part of the routine yet. */
export type Tap = Pick<CountMarker, "time" | "count">;

// Nobody counts this fast. A tap this near another one, in seconds, is a slip.
const slip = 0.05;
const redoSpan = 5;

/** The routine as if the taps were saved, to suggest what comes next. */
export function withTaps(data: Routine, taps: Tap[]): Routine {
  if (!taps.length) return data;
  const counts = [
    ...(data.counts ?? []),
    ...taps.map((tap, i) => ({ ...tap, id: "tap-" + i })),
  ].sort((a, b) => a.time - b.time);
  return { ...data, counts };
}

/** The count that keeps a tap at this time from being added, if any. */
export const tapConflict = (data: Routine, taps: Tap[], time: number) =>
  withTaps(data, taps).counts?.find((c) => Math.abs(c.time - time) < slip);

/** The taps left after going back from `time` to tap that stretch again. */
export const redoTaps = (taps: Tap[], time: number) =>
  taps.filter((tap) => tap.time < time - redoSpan || tap.time > time);

/** "2 taps not saved yet, 00:04.1 – 00:04.6" */
export function tapSummary(taps: Tap[]) {
  if (!taps.length) return tr("No taps yet.");
  const times = taps.map(({ time }) => time),
    from = showTime(Math.min(...times)),
    to = showTime(Math.max(...times));
  return tr(
    "{0} not saved yet, {1}{2}",
    plural(taps.length, "tap"),
    from,
    to === from ? "" : ` – ${to}`,
  );
}

const plural = quantity;

export function CountChoice({
  legend,
  name,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  value: number;
  onChange: (count: number) => void;
}) {
  return (
    <fieldset className="countPicker">
      <legend>{legend}</legend>
      <div>
        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
          <label key={n}>
            <input
              type="radio"
              name={name}
              value={n}
              checked={n === value}
              onChange={() => onChange(n)}
            />
            <span>{n}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Now() {
  const display = useEditor((s) => fineClock(s.time)),
    total = useEditor((s) => fineClock(end()));
  return (
    <span className="tapTime">
      <b>{display}</b> / {total}
    </span>
  );
}

/**
 * Collects counts while the song plays. Saving edits the routine, which stops
 * playback, so taps wait here until they are saved together or discarded.
 */
export function CountTapper({
  taps,
  unlooped,
  warning,
  onTaps,
  onSaved,
  onDiscard,
  onCancel,
}: {
  taps: Tap[];
  unlooped: boolean;
  warning: string;
  onTaps: (taps: Tap[]) => void;
  onSaved: (count: number) => void;
  onDiscard: () => void;
  onCancel: () => void;
}) {
  const data = useEditor((s) => s.data),
    playing = useEditor((s) => s.playing);
  const all = useMemo(() => withTaps(data, taps), [data, taps]),
    suggested = useEditor((s) => nextCount(all, s.time));
  const [chosen, choose] = useState<number | null>(null),
    [slipped, slipAt] = useState<number | null>(null),
    [refusal, refuse] = useState("");
  const pad = useRef<HTMLButtonElement>(null),
    pointed = useRef(-Infinity);
  const next = chosen ?? suggested;
  useEffect(() => document.getElementById("playCounts")?.focus(), []);
  function change(taps: Tap[]) {
    choose(null);
    slipAt(null);
    refuse("");
    onTaps(taps);
  }
  function tap() {
    const { time } = get(),
      conflict = tapConflict(data, taps, time);
    if (conflict) slipAt(conflict.time);
    else change([...taps, { time, count: next }]);
  }
  function save() {
    const error = saveCounts(taps);
    if (error) refuse(error);
    else onSaved(taps.length);
  }
  return (
    <div id="countTapper" className="sheetForm">
      <SheetBar
        id="countHeading"
        title={tr("Tap along")}
        out={
          <Leave id="countBack" onClick={onCancel}>
            {tr("Cancel")}
          </Leave>
        }
      >
        <MainAction
          type="button"
          id="saveTaps"
          disabled={!taps.length}
          full={
            taps.length
              ? tr("Save {0}", plural(taps.length, "count"))
              : tr("Save counts")
          }
          onClick={save}
        >
          {tr("Save")}
        </MainAction>
      </SheetBar>
      <div className="sheetBody">
        <p className="hint">
          {tr("Press play, then tap on every count.")}
          {unlooped && " " + tr("Looping is off, so nothing is counted twice.")}
        </p>
        <div className="tapTransport">
          <Button
            id="playCounts"
            className="soft"
            symbol={playing ? "pause" : "play"}
            onClick={() => {
              togglePlay();
              // Space and Enter tap from here on.
              if (get().playing) pad.current?.focus();
            }}
          >
            {playing ? tr("Pause") : tr("Play")}
          </Button>
          <Now />
          <Button
            id="redoCounts"
            className="soft"
            symbol="rotate-ccw"
            title={tr(
              "Go back {0} seconds and drop the taps made there",
              redoSpan,
            )}
            onClick={() => {
              const { time } = get();
              set({ playing: false });
              seek(time - redoSpan);
              change(redoTaps(taps, time));
            }}
          >
            {tr("Redo last") + " "}
            {redoSpan} s
          </Button>
        </div>
        <button
          type="button"
          id="tapPad"
          ref={pad}
          aria-label={tr("Tap count {0}", next)}
          // On the way down, since a click only comes once the finger lifts.
          onPointerDown={(e) => {
            pointed.current = e.timeStamp;
            if (!e.button) tap();
          }}
          onPointerUp={(e) => (pointed.current = e.timeStamp)}
          onKeyDown={(e) => {
            if (e.key !== " " && e.key !== "Enter") return;
            e.preventDefault();
            if (!e.repeat) tap();
          }}
          onKeyUp={(e) => e.key === " " && e.preventDefault()}
          // Screen readers and voice control click without a pointer.
          onClick={(e) => {
            if (e.timeStamp - pointed.current > 500) tap();
          }}
        >
          <b className={next === 1 ? "one" : undefined}>{next}</b>
          <span>{tr("Tap")}</span>
        </button>
        <CountChoice
          legend={tr("Next count")}
          name="nextCount"
          value={next}
          onChange={choose}
        />
        <div className="tapSummary">
          {/* Both share a place, so the pad stays under the finger. */}
          <div>
            <p role="status">
              {slipped !== null &&
                tr(
                  "Tap skipped. There is already a count at {0}.",
                  showTime(slipped),
                )}
            </p>
            {slipped === null && <p>{tapSummary(taps)}</p>}
          </div>
          <Button
            id="undoTap"
            className="soft"
            symbol="undo-2"
            aria-disabled={!taps.length}
            onClick={() => taps.length && change(taps.slice(0, -1))}
          >
            {tr("Undo tap")}
          </Button>
        </div>
        {(refusal || warning) && (
          <p className="problem" role="alert">
            {refusal || warning}
          </p>
        )}
        {taps.length > 0 && (
          <Button
            id="discardTaps"
            className="rows danger"
            symbol="trash-2"
            onClick={onDiscard}
          >
            {tr("Discard taps")}
          </Button>
        )}
      </div>
    </div>
  );
}
