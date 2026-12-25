import { tr } from "./i18n";
import { edit, get } from "./editor";
import { groupError, pruneGroupCues, type DancerGroup } from "./model";

export const sameMembers = (a: number[], b: number[]) =>
  a.length === b.length && a.every((member, i) => member === b[i]);

/** Adds a group, or changes the one with this id. Returns what to fix. */
export function saveGroup({
  id,
  name: input,
  members,
}: Omit<DancerGroup, "id"> & { id?: string }): string | null {
  const { dancers, groups = [] } = get().data;
  const index = groups.findIndex((group) => group.id === id),
    previous = groups[index];
  if (id !== undefined && !previous) return tr("This group no longer exists.");
  const error = groupError(
    { name: input, members },
    dancers.length,
    groups.filter((group) => group !== previous),
  );
  if (error) return error;
  const name = input.trim();
  if (previous?.name === name && sameMembers(previous.members, members))
    return null;
  const group: DancerGroup = {
    // randomUUID needs a secure page, which a Wi-Fi demo isn't.
    id: id ?? crypto.getRandomValues(new Uint32Array(4)).join("-"),
    name,
    members: [...members],
  };
  edit((data) => {
    const saved = (data.groups ??= []);
    if (previous) saved[index] = group;
    else saved.push(group);
  }, "playhead");
  return null;
}

export function deleteGroup(id: string) {
  if (!get().data.groups?.some((group) => group.id === id)) return;
  edit((data) => {
    data.groups = data.groups?.filter((group) => group.id !== id);
    if (!data.groups?.length) delete data.groups;
    pruneGroupCues(data);
  }, "playhead");
}
