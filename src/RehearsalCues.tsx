import { tr } from "./i18n";
import { useEffect, useId, useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { cueLabel, rehearsalCues } from "./cues";
import { end, fineClock, get, useEditor } from "./editor";
import type { Routine, StepCue } from "./model";
import { bounds } from "./rehearsal";
import { brief } from "./timeline";
import "./rehearsal-cues.css";

type EditorState = ReturnType<typeof get>;

/**
 * Cues for the playhead, as playback will reach them. Inside a loop, what comes
 * next may be back at its start. Wait is in song seconds.
 */
export function playbackCues(
  data: Routine,
  time: number,
  total: number,
  loop?: { a: number; b: number },
  dancer?: number,
) {
  const { current, next } = rehearsalCues(data, time, dancer),
    span = loop && time >= loop.a && time < loop.b ? loop : undefined,
    stop = span ? span.b : total;
  // The latest instruction stays on top when several overlap.
  current.sort((a, b) => b.start - a.start);
  const ahead = next.filter(({ start }) => start < stop);
  if (ahead.length || !span)
    return {
      current,
      next: ahead,
      wait: ahead.length ? ahead[0].start - time : 0,
      repeats: false,
    };
  const first = rehearsalCues(data, span.a, dancer),
    // One that lasts the whole loop never starts again.
    opening = first.current.filter((cue) => cue.end < span.b),
    again = opening.length
      ? opening
      : first.next.filter(({ start }) => start < span.b);
  return {
    current,
    next: again,
    wait: again.length
      ? span.b - time + Math.max(0, again[0].start - span.a)
      : 0,
    repeats: again.length > 0,
  };
}

const seconds = (wait: number) => Math.max(1, Math.ceil(wait - 1e-6));

// Two lines on the narrowest card.
const short = 34;
/** Whether the routine's cues need more room than a short text each. */
export function needsRoom(cues: StepCue[]) {
  const ordered = [...cues].sort((a, b) => a.start - b.start);
  let busy = 0;
  return ordered.some(({ text, start, end }) => {
    const together = start < busy;
    busy = Math.max(busy, end);
    return together || text.length > short;
  });
}

function Steps({
  title,
  className,
  data,
  cues,
  left,
  empty,
}: {
  title: string;
  className: string;
  data: Routine;
  cues: StepCue[];
  left?: number[]; // Seconds until each one ends.
  empty: string;
}) {
  const heading = useId(),
    list = useRef<HTMLDivElement>(null),
    shown = cues.map(({ id }) => id).join(" "),
    many = cues.length > 1;
  // A new instruction is never left scrolled out of sight.
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [shown]);
  if (!cues.length)
    return (
      <div className={className}>
        <p>{empty}</p>
      </div>
    );
  return (
    <div className={className + " on"}>
      <div ref={list} role="group" aria-labelledby={heading} tabIndex={0}>
        {many && (
          <h2 id={heading}>
            {title} · {tr("{0} cues", cues.length)}
          </h2>
        )}
        <ul>
          {cues.map((cue, i) => (
            <li
              key={cue.id}
              className={many || cue.text.length > short ? "small" : ""}
            >
              <div>
                {many ? (
                  <b>{cueLabel(data, cue)}</b>
                ) : (
                  <h2 id={heading}>
                    {title} · {cueLabel(data, cue)}
                  </h2>
                )}
                {left && <strong>{tr("{0} s left", left[i])}</strong>}
                <span>
                  {brief(fineClock(cue.start))}–{brief(fineClock(cue.end))}
                </span>
              </div>
              <p>{cue.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Timed instructions at the playhead. Nothing without cues in the routine. */
export function RehearsalCues({ focus }: { focus: number | null }) {
  const data = useEditor((s) => s.data),
    playing = useEditor((s) => s.playing),
    looping = useEditor((s) => !!bounds(s));
  // The chosen dancer may have left the roster.
  const dancer = focus === null ? undefined : data.dancers[focus],
    at = (s: EditorState) =>
      playbackCues(s.data, s.time, end(), bounds(s), dancer && focus!);
  // Each of these stays the same for many frames.
  const current = useEditor(useShallow((s) => at(s).current)),
    left = useEditor(
      useShallow((s) => current.map((cue) => seconds(cue.end - s.time))),
    ),
    next = useEditor(useShallow((s) => at(s).next)),
    wait = useEditor((s) => seconds(at(s).wait)),
    repeats = useEditor((s) => at(s).repeats);
  const roomy = useMemo(() => needsRoom(data.cues ?? []), [data.cues]);
  if (!data.cues?.length) return null;
  const whose = dancer ? " " + tr("for {0}", dancer.name) : "";
  return (
    <section
      className={
        "rehearseSteps" + (roomy ? " roomy" : "") + (playing ? "" : " paused")
      }
      aria-label={tr("Step cues{0}", whose)}
    >
      <Steps
        title={tr("Now")}
        className="now"
        data={data}
        cues={current}
        left={left}
        empty={tr("No step cue{0}", whose)}
      />
      <Steps
        title={tr(
          "Next {0}",
          tr("in {0} s{1}", wait, repeats ? tr(", on repeat") : ""),
        )}
        className="next"
        data={data}
        cues={next}
        empty={tr(
          "Nothing else{0}{1}",
          whose,
          looping ? " " + tr("in this loop") : "",
        )}
      />
    </section>
  );
}
