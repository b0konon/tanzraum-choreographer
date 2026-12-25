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
  const { width, depth } = stageSettings(data),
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
      {points.map(([x, y], i) => wings?.[i] ? null : (
        <circle
          key={i}
          data-index={i}
          cx={(x * w) / 100}
          cy={(y * h) / 100}
          r={Math.min(4.4, 25 / Math.sqrt(points.length))}
          fill={data.dancers[i].color}
        />
      ))}
    </svg>
  );
}
