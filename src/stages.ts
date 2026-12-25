import { tr } from "./i18n";
import Dexie from "dexie";
import type { Stage } from "./model";

export type SavedStage = {
  id: number;
  name: string;
  stage: Stage;
  updated: number;
};

const db = new Dexie("tanzraum-stages");
db.version(1).stores({ stages: "++id,updated" });
const stages = db.table<SavedStage, number, Omit<SavedStage, "id">>("stages");

/** In the order the dialogs show them, with the limits their fields share. */
export const stageFields = () =>
  [
    ["width", tr("Stage width (m)")],
    ["depth", tr("Stage depth (m)")],
    ["speed", tr("Max speed (m/s)")],
    ["spacing", tr("Min gap (m)")],
  ] as const;

/** Drops anything else the object carries. */
export const copyStage = ({ width, depth, speed, spacing }: Stage): Stage => ({
  width,
  depth,
  speed,
  spacing,
});
export const sameStage = (a: Stage, b: Stage) =>
  stageFields().every(([key]) => a[key] === b[key]);
export function stageProblem(stage: Stage): string | null {
  for (const [key, title] of stageFields()) {
    const value = stage[key];
    if (!Number.isFinite(value) || value < 0.1 || value > 1000)
      return tr("{0} must be between 0.1 and 1000.", title);
    if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6)
      return tr("{0} can have up to 2 decimals.", title);
  }
  return null;
}
const nameKey = (name: string) => name.trim().normalize().toLowerCase();
export function stageNameProblem(
  name: string,
  saved: SavedStage[],
  own?: number,
) {
  const length = name.trim().length;
  if (!length) return tr("Enter a name for the stage.");
  if (length > 80)
    return tr("Use up to 80 characters. This name has {0}.", length);
  const taken = saved.find(
    (row) => row.id !== own && nameKey(row.name) === nameKey(name),
  );
  return taken
    ? tr(
        "A stage called “{0}” already exists. Choose another name",
        taken.name,
      ) + (own === undefined ? tr(", or open that stage to update it.") : ".")
    : null;
}

export function listStages(): Promise<SavedStage[]> {
  return stages.orderBy("updated").reverse().toArray();
}
async function requireStage(id: number) {
  const row =
    Number.isSafeInteger(id) && id > 0 ? await stages.get(id) : undefined;
  if (!row) throw Error(tr("The saved stage no longer exists."));
  return row;
}
async function requireName(name: string, own?: number) {
  const problem = stageNameProblem(name, await stages.toArray(), own);
  if (problem) throw Error(problem);
}
function requireSettings(stage: Stage) {
  const problem = stageProblem(stage);
  if (problem) throw Error(problem);
  return copyStage(stage);
}

export async function saveStage(
  name: string,
  stage: Stage,
): Promise<SavedStage> {
  const settings = requireSettings(stage);
  return db.transaction("rw", stages, async () => {
    await requireName(name);
    const row = { name: name.trim(), stage: settings, updated: Date.now() };
    return { ...row, id: await stages.add(row) };
  });
}
// Each change leaves the other half as stored, since another tab may have
// changed it after this one listed the stages.
export async function renameStage(id: number, name: string): Promise<void> {
  await db.transaction("rw", stages, async () => {
    await requireStage(id);
    await requireName(name, id);
    await stages.update(id, { name: name.trim(), updated: Date.now() });
  });
}
export async function updateStage(id: number, stage: Stage): Promise<void> {
  const settings = requireSettings(stage);
  await db.transaction("rw", stages, async () => {
    await requireStage(id);
    await stages.update(id, { stage: settings, updated: Date.now() });
  });
}
export async function deleteStage(id: number): Promise<void> {
  await db.transaction("rw", stages, async () => {
    await requireStage(id);
    await stages.delete(id);
  });
}
