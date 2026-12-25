import { useEffect, useRef, type ComponentPropsWithRef } from "react";
import { icons } from "./icons";
import { stageSettings } from "./formations";
import type { Point, Routine, Wing } from "./model";
export type SymbolName = keyof typeof icons;
export function Icon({ name }: { name: SymbolName }) {
  return (
    <svg
      aria-hidden
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: icons[name] }}
    />
  );
}
export function Button({
  symbol,
  children,
  ...props
}: ComponentPropsWithRef<"button"> & { symbol?: SymbolName }) {
  return (
    <button type="button" {...props}>
      {symbol && <Icon name={symbol} />}
      {children}
    </button>
  );
}
// The SVG counterparts of object-fit.
const aspects = {
  contain: "xMidYMid meet",
  cover: "xMidYMid slice",
  fill: "none",
};
export const meters = (value: number) => value.toFixed(2) + " m";
export function Mini({
  data,
  points,
  wings,
  from,
  duration,
}: {
  data: Routine;
  points: Point[];
  wings?: Wing[]; // Dancers waiting in a wing get no marker.
  from?: Point[];
  duration?: number;
}) {
  const { background } = data,
    { width, depth } = stageSettings(data),
    scale = 100 / Math.max(width, depth),
    w = width * scale,
    h = depth * scale;
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (
      !from ||
      !duration ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    ref.current?.querySelectorAll("circle").forEach((el) => {
      const i = Number(el.dataset.index),
        [x, y] = from[i],
        [a, b] = points[i];
      el.animate(
        [
          {
            transform: `translate(${((x - a) * w) / 100}px,${((y - b) * h) / 100}px)`,
          },
          { transform: "translate(0,0)" },
        ],
        duration * 1000,
      );
    });
  }, [from, points, duration, w, h]);
  return (
    <svg ref={ref} viewBox={`-5 -5 ${w + 10} ${h + 10}`} aria-hidden>
      <rect
        width={w}
        height={h}
        rx="1"
        fill="var(--floor)"
        stroke="var(--axis)"
        strokeWidth=".65"
      />
      {background && (
        <>
          <image
            href={background.src}
            width={w}
            height={h}
            preserveAspectRatio={aspects[background.fit]}
            opacity={background.opacity}
            style={{ clipPath: "inset(0 round 1px)", pointerEvents: "none" }}
          />
          {/* The image covers the inner half of the floor's outline. */}
          <rect
            width={w}
            height={h}
            rx="1"
            fill="none"
            stroke="var(--axis)"
            strokeWidth=".65"
          />
        </>
      )}
      {/* The nested viewport clips objects at the edge of the floor. */}
      {!!data.obstacles?.length && (
        <svg width={w} height={h}>
          {data.obstacles.map((o) => {
            const color = o.kind === "zone" ? "var(--danger)" : "var(--control)",
              look = {
                fill: color,
                fillOpacity: o.kind === "zone" ? 0.14 : 0.35,
                stroke: color,
                strokeWidth: 0.8,
                strokeDasharray: o.kind === "zone" ? "2 1.5" : undefined,
              },
              x = (o.x * w) / 100,
              y = (o.y * h) / 100,
              rx = (o.width * w) / 200,
              ry = (o.height * h) / 200;
            return o.shape === "ellipse" ? (
              <ellipse key={o.id} cx={x} cy={y} rx={rx} ry={ry} {...look} />
            ) : (
              <rect
                key={o.id}
                x={x - rx}
                y={y - ry}
                width={2 * rx}
                height={2 * ry}
                {...look}
              />
            );
          })}
        </svg>
      )}
      {points.map(([x, y], i) => wings?.[i] ? null : (
        <circle
          key={i}
          data-index={i}
          cx={(x * w) / 100}
          cy={(y * h) / 100}
          r={Math.min(4.4, 25 / Math.sqrt(points.length))}
          fill={data.dancers[i].color}
          // Keeps markers apart from an image of a similar color.
          stroke={background && "var(--floor)"}
          strokeWidth={background && 0.7}
        />
      ))}
    </svg>
  );
}
