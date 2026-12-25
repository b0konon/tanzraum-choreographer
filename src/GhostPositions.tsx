import { tr } from "./i18n";
import { memo, type CSSProperties } from "react";
import { Icon } from "./shared";
import { ghostModes, type GhostFrame, type GhostMode } from "./ghosts";
import type { Routine } from "./model";
import "./ghosts.css";

const labels: Record<GhostMode, string> = {
  get off() {
    return tr("Off");
  },
  get previous() {
    return tr("Previous");
  },
  get next() {
    return tr("Next");
  },
  get both() {
    return tr("Both");
  },
};

// A transparent native select covers the label, so touch devices open their
// own picker and the control stays icon-sized on small phones.
export function GhostControl({
  mode,
  onChange,
}: {
  mode: GhostMode;
  onChange: (mode: GhostMode) => void;
}) {
  return (
    <label
      className={"ghostControl" + (mode === "off" ? "" : " active")}
      title={tr("Show ghost positions from neighboring formations")}
    >
      <Icon name="ghost" />
      <span aria-hidden>{mode === "off" ? tr("Ghosts") : labels[mode]}</span>
      <select
        id="ghosts"
        aria-label={tr("Ghost positions")}
        value={mode}
        onChange={(e) => onChange(e.target.value as GhostMode)}
        onKeyDown={(e) => {
          // Space opens the picker instead of starting playback. Left and
          // right keep changing formations. Up and down change the mode.
          if (e.code === "Space") e.stopPropagation();
          if (e.key === "ArrowLeft" || e.key === "ArrowRight")
            e.preventDefault();
        }}
      >
        {ghostModes.map((value) => (
          <option key={value} value={value}>
            {labels[value]}
          </option>
        ))}
      </select>
    </label>
  );
}

export const GhostLayer = memo(function GhostLayer({
  frames,
  dancers,
}: {
  frames: GhostFrame[];
  dancers: Routine["dancers"];
}) {
  return (
    <div className="ghostLayer" aria-hidden>
      {frames.map(({ side, form }) =>
        form?.points.map(([x, y], i) =>
          form.wings?.[i] ? null : (
            <div
              key={side + i}
              className={"ghost " + side}
              style={
                {
                  "--dancer": dancers[i].color,
                  left: x + "%",
                  top: y + "%",
                } as CSSProperties
              }
            >
              {dancers[i].name[0]}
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
