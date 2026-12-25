import { tr } from "./i18n";
import { useEffect, useRef } from "react";
import { countAt } from "./counts";
import { fineClock, useEditor } from "./editor";
import "./rehearsal-count.css";

/**
 * The count last marked at or before the playhead, never one in between.
 * Nothing without counts in the routine.
 */
export function RehearsalCount() {
  const counts = useEditor((s) => s.data.counts),
    marked = useEditor((s) => countAt(s.data, s.time));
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
      <h2 id="rehearseCountLabel">{tr("Last marked count")}</h2>
      <b className={marked ? "" : "none"}>{marked?.count ?? "–"}</b>
      <span>
        {marked ? tr("at {0}", fineClock(marked.time)) : tr("None yet")}
      </span>
      {marked?.note && (
        <p ref={note} tabIndex={0}>
          {marked.note}
        </p>
      )}
    </section>
  );
}
