import { tr } from "./i18n";
import type { CSSProperties } from "react";
import type { Obstacle } from "./model";
import "./obstacle-layer.css";

export const obstacleKinds = {
  get prop() {
    return tr("prop");
  },
  get zone() {
    return tr("restricted zone");
  },
};

/** Fixed props and restricted zones. Fills the floor, below the dancers. */
export function ObstacleLayer({
  obstacles,
  mirrored,
}: {
  obstacles?: Obstacle[];
  mirrored?: boolean;
}) {
  if (!obstacles?.length) return null;
  const items = obstacles.map((item) => ({
    ...item,
    style: {
      "--x": mirrored ? 100 - item.x : item.x,
      "--y": item.y,
      "--w": item.width,
      "--h": item.height,
    } as CSSProperties,
  }));
  return (
    <div className="obstacleLayer">
      {items.map(({ id, name, kind, shape, style }) => (
        <div
          key={id}
          className={`obstacle ${kind} ${shape}`}
          style={style}
          role="img"
          aria-label={`${name}, ${obstacleKinds[kind]}`}
        />
      ))}
      {/* Names come last, so no other object covers them. */}
      {items.map(({ id, name, kind, y, style }) => (
        <span
          key={id}
          className={`obstacleName ${kind}${y > 50 ? " above" : ""}`}
          style={style}
          aria-hidden
        >
          <span>{name}</span>
        </span>
      ))}
    </div>
  );
}
