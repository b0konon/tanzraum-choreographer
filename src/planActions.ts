import { tr } from "./i18n";
import { edit, get } from "./editor";
import { normalizePlan, type RehearsalPlan } from "./model";

export function savePlan(
  input: Omit<RehearsalPlan, "id"> & { id?: string },
): string | null {
  const plans = get().data.plans ?? [];
  const index = plans.findIndex((plan) => plan.id === input.id);
  if (input.id !== undefined && index < 0)
    return tr("This rehearsal plan no longer exists.");

  const id = input.id ?? crypto.getRandomValues(new Uint32Array(4)).join("-");
  const plan = normalizePlan({ ...input, id });
  if (typeof plan === "string") return plan;
  if (index >= 0 && JSON.stringify(plans[index]) === JSON.stringify(plan))
    return null;

  edit((draft) => {
    const list = (draft.plans ??= []);
    if (index < 0) list.push(plan);
    else list[index] = plan;
  }, "playhead");
  return null;
}

export function deletePlan(id: string): void {
  const index = get().data.plans?.findIndex((plan) => plan.id === id) ?? -1;
  if (index < 0) return;
  edit((draft) => {
    draft.plans!.splice(index, 1);
    if (!draft.plans!.length) delete draft.plans;
  }, "playhead");
}

export function togglePlanItem(id: string, index: number): void {
  const plans = get().data.plans;
  const position = plans?.findIndex((plan) => plan.id === id) ?? -1;
  if (!Number.isInteger(index) || !plans?.[position]?.items[index]) return;
  edit((draft) => {
    const item = draft.plans![position].items[index];
    item.done = !item.done;
  }, "playhead");
}
