import "fake-indexeddb/auto";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  edit,
  get,
  historyStep,
  init,
  listProjects,
  seek,
  select,
  useEditor,
} from "../src/editor";
import {
  defaultGroupName,
  GroupForm,
  GroupList,
  GroupPicker,
  restrictions,
} from "../src/GroupTools";
import { deleteGroup, saveGroup } from "../src/groups";
import { removeDancer, sample, type Routine } from "../src/model";
import { movable, setLocked } from "../src/selection";
import { library, projectFiles, validateRoutine } from "../src/storage";
import { setWing } from "../src/wings";

const none = () => {};
/** Server rendering reads the store's initial state. */
function render(element: ReactElement) {
  useEditor.getInitialState().data = get().data;
  return renderToStaticMarkup(element);
}
const groups = () => get().data.groups;
const members = () => groups()?.map((group) => group.members);

beforeEach(async () => {
  globalThis.alert = none;
  await library.create({ data: sample() });
  await init();
});
afterEach(async () => {
  await listProjects();
});

test("saving keeps the order selected and leaves formations and playhead alone", () => {
  seek(18.25);
  const { forms, dancers } = get().data;
  const picked = [5, 0, 3];
  expect(saveGroup({ name: "  Trio ", members: picked })).toBeNull();
  picked.push(1);
  expect(groups()).toEqual([
    { id: expect.any(String), name: "Trio", members: [5, 0, 3] },
  ]);
  expect(get()).toMatchObject({ time: 18.25, index: 2 });
  expect(get().data).toMatchObject({ forms, dancers });
  expect(get().past).toHaveLength(1);
});

test("rename, update and delete each take one undo step", () => {
  saveGroup({ name: "Front", members: [1, 0] });
  saveGroup({ name: "Back", members: [6, 7] });
  const [front, back] = groups()!;
  saveGroup({ ...front, name: "Front row" });
  saveGroup({ ...front, name: "Front row", members: [2, 1] });
  deleteGroup(back.id);
  expect(groups()).toEqual([{ ...front, name: "Front row", members: [2, 1] }]);
  deleteGroup(front.id);
  expect(get().data).not.toHaveProperty("groups");
  expect(get().past).toHaveLength(6);
  historyStep();
  historyStep();
  historyStep();
  expect(groups()).toEqual([{ ...front, name: "Front row" }, back]);
  historyStep();
  expect(groups()).toEqual([front, back]);
  historyStep(true);
  expect(groups()![0].name).toBe("Front row");
});

test("refused and unchanged saves leave history untouched", () => {
  saveGroup({ name: "Café", members: [1, 0] });
  const [group] = groups()!,
    before = get();
  for (const [name, who] of [
    [" ", [1]],
    ["x".repeat(81), [1]],
    [" CAFE\u0301 ", [1]],
    ["New", []],
    ["New", [1, 1]],
    ["New", [8]],
    ["New", [-1]],
    ["New", [0.5]],
  ] as [string, number[]][])
    expect(saveGroup({ name, members: who })).toEqual(expect.any(String));
  expect(saveGroup({ ...group, id: "gone" })).toContain("no longer exists");
  deleteGroup("gone");
  expect(saveGroup(group)).toBeNull();
  expect(get()).toBe(before);
  // The same dancers in another order are a change, and so is a new case.
  expect(saveGroup({ ...group, name: "CAFÉ", members: [0, 1] })).toBeNull();
  expect(members()).toEqual([[0, 1]]);
});

test("removing a dancer reindexes groups, drops empty ones and can be undone", () => {
  saveGroup({ name: "Mixed", members: [5, 2, 0, 3] });
  saveGroup({ name: "Solo", members: [2] });
  const before = get().data;
  edit((d) => removeDancer(d, 2));
  expect(members()).toEqual([[4, 0, 2]]);
  const names = (data: Routine) =>
    data.groups![0].members.map((i) => data.dancers[i].name);
  expect(names(get().data)).toEqual(["Noah", "Mia", "Finn"]);
  expect(() => validateRoutine(structuredClone(get().data))).not.toThrow();
  historyStep();
  expect(get().data).toEqual(before);
  historyStep(true);
  expect(members()).toEqual([[4, 0, 2]]);

  const solo = { ...sample(), groups: [{ id: "a", name: "A", members: [0] }] };
  removeDancer(solo, 0);
  expect(solo).not.toHaveProperty("groups");
  const legacy = sample();
  removeDancer(legacy, 0);
  expect(legacy).not.toHaveProperty("groups");
});

test("groups survive autosave, reopening, duplication and archives", async () => {
  saveGroup({ name: "Trio", members: [5, 0, 3] });
  const saved = structuredClone(get().data);
  const [row] = await listProjects();
  expect(row.data).toEqual(saved);
  await init();
  expect(get().data).toEqual(saved);
  expect((await library.duplicate(row.id)).data.groups).toEqual(saved.groups);
  const file = await projectFiles.save({ data: saved });
  expect((await projectFiles.open(file)).data).toEqual(saved);
});

test("imports trim names, reject invalid groups and accept legacy files", () => {
  const group = { id: "one", name: " Front ", members: [1, 0] };
  const check = (value: unknown) =>
    validateRoutine({ ...sample(), groups: value } as Routine);
  for (const value of [
    null,
    {},
    [null],
    [group, group],
    [group, { ...group, id: "two", name: "front" }],
    [{ ...group, id: " " }],
    [{ ...group, name: 1 }],
    [{ ...group, name: "" }],
    [{ ...group, members: undefined }],
    [{ ...group, members: [] }],
    [{ ...group, members: [0, 0] }],
    [{ ...group, members: [8] }],
    [{ ...group, members: ["0"] }],
    [{ ...group, members: [0, null] }],
    [{ ...group, members: [0, , 1] }],
  ])
    expect(() => check(value)).toThrow();
  expect(check([group]).groups).toEqual([{ ...group, name: "Front" }]);
  expect(validateRoutine(sample())).toEqual(sample());
});

test("the list shows restrictions per formation and position tools respect them", () => {
  saveGroup({ name: "Trio", members: [5, 0, 3] });
  edit((d) => {
    setLocked(d.forms[1], [0], true);
    setWing(d.forms[1], [3], "left");
  });
  const list = (index: number, ids: number[] = []) => {
    select(index);
    return render(
      createElement(GroupList, {
        form: get().data.forms[index],
        ids,
        onRecall: none,
        onNew: none,
        onEdit: none,
      }),
    );
  };
  const [opening, rows] = get().data.forms;
  expect(restrictions(opening, [5, 0, 3])).toBe("");
  expect(list(0)).not.toContain("locked");
  expect(list(1)).toContain("3 dancers · 1 locked · 1 in a wing");
  expect(list(1)).toContain("Noah, Mia, Finn");
  expect(movable(rows, [5, 0, 3])).toEqual([5]);
  const create = (html: string) => html.match(/<button[^>]*id="newGroup"[^>]*>/)![0];
  expect(create(list(0))).toContain("disabled");
  expect(create(list(0, [2]))).not.toContain("disabled");
});

test("the form offers the current selection only when it differs", () => {
  const form = (initial: { id?: string; members: number[] }, ids: number[]) =>
    render(
      createElement(GroupForm, {
        initial: { name: "Trio", ...initial },
        ids,
        onSaved: none,
        onDelete: none,
        onCancel: none,
      }),
    );
  const update = (html: string) =>
    html.match(/<button[^>]*id="updateGroup"[^>]*>/)?.[0];
  expect(update(form({ members: [1] }, [1]))).toBeUndefined();
  expect(update(form({ id: "a", members: [1, 0] }, [1, 0]))).toContain("disabled");
  expect(update(form({ id: "a", members: [1, 0] }, []))).toContain("disabled");
  expect(update(form({ id: "a", members: [1, 0] }, [0, 1]))).not.toContain("disabled");
});

test("the button counts saved groups and new ones get a free name", () => {
  const button = () =>
    render(
      createElement(GroupPicker, {
        form: get().data.forms[0],
        ids: [],
        disabled: false,
        onRecall: none,
      }),
    );
  expect(button()).toContain('aria-label="Groups"');
  expect(button()).not.toContain("<dialog");
  saveGroup({ name: "group 1", members: [1] });
  expect(button()).toContain('aria-label="Groups, 1 saved"');
  expect(defaultGroupName(groups())).toBe("Group 2");
});
