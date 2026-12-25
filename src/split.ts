import { tr } from "./i18n";
import type { Formation, Routine } from "./model";

const shortest = 0.1;
// Adding up cue times can miss a limit by a few floating-point steps.
const slack = 1e-8;

export type SplitPlan =
  { first: number; second: number; reason?: undefined } | { reason: string };

/** Durations on both sides of the playhead, or why it can't split here. */
export function planSplit(
  forms: readonly Formation[],
  index: number,
  time: number,
): SplitPlan {
  const form = forms[index];
  if (!form || !Number.isFinite(time))
    return { reason: tr("Move the playhead into a formation.") };
  const { duration } = form;
  // Any travel left on the last formation has nowhere to go, so it all holds.
  const last = index === forms.length - 1,
    travel = last ? 0 : form.travel,
    hold = duration - travel;
  if (hold < slack)
    return {
      reason: tr(
        "Everyone is moving for this whole formation. There is no hold to split.",
      ),
    };
  if (Math.min(hold, duration - shortest) < shortest - slack)
    return {
      reason: tr(
        "This hold is too short to split. Each part needs at least 0.1 s.",
      ),
    };

  const elapsed =
    time - forms.slice(0, index).reduce((sum, f) => sum + f.duration, 0);
  if (!last && elapsed > hold + slack)
    return {
      reason: tr(
        "Dancers are moving here. Move the playhead back into the hold.",
      ),
    };
  if (elapsed < shortest - slack)
    return {
      reason: tr(
        "Too close to the start. Move the playhead at least 0.1 s into this formation.",
      ),
    };
  if (duration - elapsed < shortest - slack)
    return {
      reason: tr(
        "Too close to the end. Move the playhead at least 0.1 s before it.",
      ),
    };
  return {
    first: Math.max(shortest, elapsed),
    second: Math.max(shortest, travel, duration - elapsed),
  };
}

// "Circle" gives "Circle part 2". Splitting that gives "Circle part 3".
function partName(name: string, forms: readonly Formation[]) {
  const base = name.replace(/ part \d+$/, ""),
    taken = new Set(forms.map((form) => form.name));
  let part = 2;
  while (taken.has(tr("{0} part {1}", base, part))) part++;
  return tr("{0} part {1}", base, part);
}

/** Hold in the original formation, then move on from an independent copy. */
export function splitFormation(data: Routine, index: number, time: number) {
  const plan = planSplit(data.forms, index, time);
  if (plan.reason !== undefined) return false;
  const form = data.forms[index],
    second = structuredClone(form);
  second.name = partName(form.name, data.forms);
  second.note = ""; // The cue belongs to the start of the hold.
  second.duration = plan.second;
  second.travel = Math.min(form.travel, plan.second);
  // Keep the original object first. The editor resets the previous
  // formation's curves and timings if it leads to a different one.
  form.duration = plan.first;
  form.travel = 0;
  delete form.controls;
  delete form.timings;
  data.forms.splice(index + 1, 0, second);
  return true;
}
