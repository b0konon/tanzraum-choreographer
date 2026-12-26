import { tr } from "./i18n";
import { memo, type CSSProperties } from "react";
import type { GhostFrame, GhostSide } from "./ghosts";
import type { Routine } from "./model";
import "./ghosts.css";

const labels: Record<GhostSide, string> = {
  get previous() {
    return tr("Previous");
  },
  get next() {
    return tr("Next");
  },
};

export const GhostLayer = memo(function GhostLayer({
  frames,
  dancers,
  initials,
  mirrored = false,
  chosen = null,
}: {
  frames: GhostFrame[];
  dancers: Routine["dancers"];
  initials: string[];
  mirrored?: boolean;
  chosen?: number | null; // Everyone else fades.
}) {
  return (
    <div className="ghostLayer" aria-hidden>
      {frames.map(({ side, form }) =>
        form?.points.map(([x, y], i) =>
          form.wings?.[i] ? null : (
            <div
              key={side + i}
              className={
                "ghost " +
                side +
                (chosen === null || chosen === i ? "" : " faded")
              }
              style={
                {
                  "--dancer": dancers[i].color,
                  left: (mirrored ? 100 - x : x) + "%",
                  top: y + "%",
                } as CSSProperties
              }
            >
              {initials[i]}
            </div>
          ),
        ),
      )}
    </div>
  );
});

export function GhostLegend({ frames }: { frames: GhostFrame[] }) {
  return frames.map(({ side, form }) => (
    <div key={side} className={"ghostLegend " + side}>
      <i aria-hidden />
      <span>
        <span className="ghostSide">{labels[side]}: </span>
        {form
          ? form.name
          : side === "previous"
            ? tr("None (start)")
            : tr("None (end)")}
      </span>
    </div>
  ));
}
