import type { Stage, StageBackground } from "./model";
import "./stage-backdrop.css";

/** The size of a grid square in metres. */
export function gridStep({ width, depth }: Stage) {
  const longest = Math.max(width, depth);
  return longest > 25 ? Math.ceil(longest / 20) : longest < 3 ? 0.25 : 1;
}

/** Fills its positioned parent. Goes before the grid, objects and dancers. */
export function BackdropImage({ background }: { background?: StageBackground }) {
  return background ? (
    <img
      className="backdropImage"
      src={background.src}
      alt=""
      draggable={false}
      style={{ opacity: background.opacity, objectFit: background.fit }}
    />
  ) : null;
}

export function StageGrid({ stage }: { stage: Stage }) {
  const step = gridStep(stage);
  return (
    <div
      className="stageGrid"
      style={{
        backgroundSize: `${(100 * step) / stage.width}% ${(100 * step) / stage.depth}%`,
      }}
    />
  );
}
