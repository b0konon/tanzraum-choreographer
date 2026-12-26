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

/** Safari rounds a repeated background's size, so each line has its place. */
export function GridLines({ stage }: { stage: Stage }) {
  const step = gridStep(stage),
    places = (length: number) =>
      Array.from(
        { length: Math.ceil(length / step - 1e-6) - 1 },
        (_, i) => (100 * (i + 1) * step) / length + "%",
      );
  return (
    <svg className="gridLines" aria-hidden>
      {places(stage.width).map((x) => (
        <line key={x} x1={x} x2={x} y1="0" y2="100%" />
      ))}
      {places(stage.depth).map((y) => (
        <line key={"y" + y} x1="0" x2="100%" y1={y} y2={y} />
      ))}
    </svg>
  );
}

export function StageGrid({ stage }: { stage: Stage }) {
  return (
    <div className="stageGrid">
      <GridLines stage={stage} />
    </div>
  );
}
