import { tr } from "./i18n";
import { get, switchProject } from "./editor";
import { removeDancer, type Routine } from "./model";
import { redistributeGaps } from "./redistributeGaps";
import { stageSettings } from "./formations";
import { library } from "./storage";

export type CastChange = {
  index: number;
  substitute?: { name: string; color: string };
};

const nameKey = (name: string) => name.trim().normalize().toLowerCase();
const invalid = (error: string) => ({ data: null, error });

export function planCast(
  source: Routine,
  title: string,
  changes: CastChange[],
  redistribute?: readonly number[],
): { data: Routine | null; error: string | null; adjusted?: number[] } {
  if (typeof title !== "string" || !title.trim() || title.trim().length > 45)
    return invalid(tr("Enter a project title between 1 and 45 characters."));
  if (!changes.length) return invalid(tr("Choose at least one absent dancer."));

  const absent = new Set<number>();
  for (const { index } of changes) {
    if (!Number.isInteger(index) || index < 0 || index >= source.dancers.length)
      return invalid(tr("Choose a dancer from the current cast."));
    if (absent.has(index))
      return invalid(tr("Choose each absent dancer once."));
    absent.add(index);
  }

  // Only new names must be unique. Existing names can repeat in imported casts.
  const names = new Set(
    source.dancers.flatMap(({ name }, i) =>
      absent.has(i) ? [] : [nameKey(name)],
    ),
  );
  const replacements = new Map<number, Routine["dancers"][number]>();
  const gaps: number[] = [];
  for (const { index, substitute } of changes) {
    if (substitute === undefined) {
      gaps.push(index);
      continue;
    }
    const name =
      typeof substitute?.name === "string" ? substitute.name.trim() : "";
    if (!name || name.length > 80)
      return invalid(
        tr("Enter a substitute name between 1 and 80 characters."),
      );
    const { color } = substitute;
    if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color))
      return invalid(tr("Use a six-digit hex color for each substitute."));
    const key = nameKey(name);
    if (key === nameKey(source.dancers[index].name))
      return invalid(tr("Choose a different name for the substitute."));
    if (names.has(key))
      return invalid(
        tr("Each substitute needs a unique name in the new cast."),
      );
    names.add(key);
    replacements.set(index, { name, color });
  }
  if (gaps.length === source.dancers.length)
    return invalid(tr("Keep at least one dancer in the new cast."));

  const data = structuredClone(source);
  data.title = title.trim();
  // Apply original roster indices before closing gaps from right to left.
  for (const [index, dancer] of replacements) data.dancers[index] = dancer;
  const adjusted: number[] = [];
  if (redistribute?.length && gaps.length) {
    const stage = stageSettings(source);
    const missing = new Set(gaps);
    const selected = new Set(redistribute);
    source.forms.forEach((form, i) => {
      if (!selected.has(i)) return;
      const points = redistributeGaps(form, stage, missing, absent);
      if (points) {
        data.forms[i].points = points;
        adjusted.push(i);
      }
    });
  }
  for (const index of gaps.sort((a, b) => b - a)) removeDancer(data, index);
  return { data, error: null, ...(redistribute?.length && { adjusted }) };
}

export async function createCastProject(
  title: string,
  changes: CastChange[],
  redistribute?: readonly number[],
): Promise<string | null> {
  const { data: source, track, busy } = get();
  if (busy) return tr("Wait for the current project to finish opening.");
  const { data, error } = planCast(source, title, changes, redistribute);
  if (!data) return error;
  await switchProject(() => library.create({ data, track }));
  return get().data === data
    ? null
    : tr("Could not open the new cast project.");
}
