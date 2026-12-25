import { tr } from "./i18n";
import Dexie from "dexie";
import { matchPositions } from "./formations";
import type { Formation, Point, Stage } from "./model";

export type Preset = {
  id: number;
  name: string;
  points: Point[];
  updated: number;
};

const db = new Dexie("tanzraum-presets");
db.version(1).stores({ presets: "++id,updated" });
const presets = db.table<Preset, number, Omit<Preset, "id">>("presets");

export function listPresets(): Promise<Preset[]> {
  return presets.orderBy("updated").reverse().toArray();
}

async function requirePreset(id: number) {
  if (!Number.isSafeInteger(id) || id < 1 || !(await presets.get(id)))
    throw Error(tr("The preset no longer exists."));
}

function geometryError(points: Point[]): string | null {
  if (!Array.isArray(points) || points.length < 1 || points.length > 60)
    return tr("A preset needs between 1 and 60 positions.");
  for (const point of points) {
    if (
      !Array.isArray(point) ||
      point.length !== 2 ||
      !onstage(point[0]) ||
      !onstage(point[1])
    )
      return tr("Every preset position must be onstage (0–100%).");
  }
  return null;
}

function onstage(value: number) {
  return Number.isFinite(value) && value >= 0 && value <= 100;
}

function copyPoint([x, y]: Point): Point {
  return [x, y];
}

export async function savePreset(
  name: string,
  points: Point[],
  id?: number,
): Promise<Preset> {
  const title = typeof name === "string" ? name.trim() : "";
  if (!title || title.length > 80)
    throw Error(tr("Enter a preset name between 1 and 80 characters."));
  const error = geometryError(points);
  if (error) throw Error(error);
  const snapshot = points.map(copyPoint);
  return db.transaction("rw", presets, async () => {
    if (id !== undefined) await requirePreset(id);
    const key = title.normalize().toLowerCase();
    const duplicate = await presets
      .filter((p) => p.id !== id && p.name.normalize().toLowerCase() === key)
      .first();
    if (duplicate) throw Error(tr("A preset with that name already exists."));
    const row = { name: title, points: snapshot, updated: Date.now() };
    if (id === undefined) return { ...row, id: await presets.add(row) };
    await presets.update(id, row);
    return { ...row, id };
  });
}

export async function deletePreset(id: number): Promise<void> {
  await db.transaction("rw", presets, async () => {
    await requirePreset(id);
    await presets.delete(id);
  });
}

export function presetPlan(
  form: Formation,
  stage: Stage,
  preset: Preset,
): { points: Point[]; error: string | null } {
  const points = form.points.map(copyPoint);
  const error = geometryError(preset.points);
  if (error) return { points, error };
  const indices = points
    .map((_, i) => i)
    .filter((i) => !form.locked?.[i] && !form.wings?.[i]);
  if (indices.length !== preset.points.length)
    return {
      points,
      error: tr(
        "The preset has {0} positions for {1} unlocked onstage dancers. The counts must match.",
        preset.points.length,
        indices.length,
      ),
    };
  const assigned = matchPositions(
    indices.map((i) => points[i]),
    preset.points,
    stage,
  );
  indices.forEach((i, j) => {
    points[i] = copyPoint(assigned[j]);
  });
  return { points, error: null };
}
