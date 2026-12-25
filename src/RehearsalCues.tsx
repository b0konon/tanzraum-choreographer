import { tr } from "./i18n";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cueLabel, rehearsalCues } from "./cues";
import { end, fineClock, useEditor } from "./editor";
import type { Routine, StepCue } from "./model";
import { bounds } from "./rehearsal";
import "./rehearsal-cues.css";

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

function Steps({
  title,
  className,
  data,
  cues,
  empty,
  timing,
}: {
  title: string;
  className: string;
  data: Routine;
  cues: StepCue[];
  empty: string;
  timing: (cue: StepCue) => ReactNode;
}) {
  const heading = useId(),
    list = useRef<HTMLDivElement>(null),
    shown = cues.map(({ id }) => id).join(" ");
  // A new instruction is never left scrolled out of sight.
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [shown]);
  return (
    <div className={className}>
      <h2 id={heading}>
        {title}
        {cues.length > 1 && <small>{cues.length} cues</small>}
      </h2>
      <div ref={list} role="group" aria-labelledby={heading} tabIndex={0}>
        {cues.length ? (
          <ul>
            {cues.map((cue) => {
              const { id, text, start, end, target } = cue;
              return (
                <li key={id}>
                  <p>{text}</p>
                  <div>
                    <b>
                      {typeof target === "object" && "dancer" in target && (
                        <i
                          aria-hidden
                          style={{
                            background: data.dancers[target.dancer]?.color,
                          }}
                        />
                      )}
                      {cueLabel(data, cue)}
                    </b>
                    <strong>{timing(cue)}</strong>
                    <span>
                      {fineClock(start)}–{fineClock(end)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p>{empty}</p>
        )}
      </div>
    </div>
  );
}

/** Timed instructions at the playhead. Nothing without cues in the routine. */
export function RehearsalCues({ focus }: { focus: number | null }) {
  const state = useEditor(),
    { data, time } = state;
  if (!data.cues?.length) return null;
  // The chosen dancer may have left the roster.
  const dancer = focus === null ? undefined : data.dancers[focus],
    loop = bounds(state),
    { current, next, wait, repeats } = playbackCues(
      data,
      time,
      end(),
      loop,
      dancer && focus!,
    ),
    whose = dancer ? " " + tr("for {0}", dancer.name) : "";
  return (
    <section className="rehearseSteps" aria-label={tr("Step cues{0}", whose)}>
      <Steps
        title={tr("Now")}
        className="now"
        data={data}
        cues={current}
        empty={tr("No step cue{0}", whose)}
        timing={(cue) => tr("{0} s left", seconds(cue.end - time))}
      />
      <Steps
        title={tr("Next")}
        className="next"
        data={data}
        cues={next}
        empty={tr(
          "Nothing else{0}{1}",
          whose,
          loop ? " " + tr("in this loop") : "",
        )}
        timing={() =>
          tr("in {0} s{1}", seconds(wait), repeats ? tr(", on repeat") : "")
        }
      />
    </section>
  );
}
