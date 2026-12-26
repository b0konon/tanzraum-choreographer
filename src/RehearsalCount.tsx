import { tr } from "./i18n";
import { useEffect, useRef } from "react";
import { countAt } from "./counts";
import { fineClock, useEditor } from "./editor";
import { brief } from "./timeline";
import "./rehearsal-count.css";

// Seconds after which a count is no longer the one being danced.
const fresh = 3;

/**
 * The count last marked at or before the playhead, never one in between.
 * Nothing without counts in the routine.
 */
export function RehearsalCount() {
  const counts = useEditor((s) => s.data.counts),
    marked = useEditor((s) => countAt(s.data, s.time)),
    // While the marks keep coming, the number needs no explanation.
    live = useEditor(
      (s) => s.playing && !!marked && s.time - marked.time < fresh,
    );
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (note.current) note.current.scrollTop = 0;
  }, [marked]);
  if (!counts?.length) return null;
  return (
    <section
      // Room for notes is there from the start, so the floor never moves.
      className={"rehearseCount" + (counts.some((c) => c.note) ? " noted" : "")}
      aria-labelledby="rehearseCountLabel"
    >
      <div className="tally">
        <b className={marked ? "" : "none"}>{marked?.count ?? "–"}</b>
        <div aria-hidden>
          {Array.from({ length: 8 }, (_, i) => (
            <i
              key={i}
              className={
                marked && i < marked.count
                  ? i === marked.count - 1
                    ? "now"
                    : "past"
                  : ""
              }
            />
          ))}
        </div>
      </div>
      <div className="countInfo">
        <div className={live ? "live" : ""}>
          <h2 id="rehearseCountLabel">{tr("Last marked count")}</h2>{" "}
          <span>
            {marked
              ? tr("at {0}", brief(fineClock(marked.time)))
              : tr("None yet")}
          </span>
        </div>
        {marked?.note && (
          <p ref={note} tabIndex={0}>
            {marked.note}
          </p>
        )}
      </div>
    </section>
  );
}
