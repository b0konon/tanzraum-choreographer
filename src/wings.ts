import type { Formation, Point, Wing } from "./model";

export function setWing(form: Formation, ids: number[], wing: Wing): void {
  for (const i of ids) {
    if (!Number.isInteger(i) || !form.points[i] || form.locked?.[i]) continue;
    if ((form.wings?.[i] ?? null) === wing) continue;
    form.wings ??= form.points.map(() => null);
    form.wings[i] = wing;
    if (!wing && !form.wings.some(Boolean)) delete form.wings;
  }
}

export function wingPoint(point: Point, wing?: Wing): Point {
  return wing ? [wing === "left" ? -10 : 110, point[1]] : point;
}

export function stagePoints(form: Formation): Point[] {
  return form.points.map((point, i) => wingPoint(point, form.wings?.[i]));
}
