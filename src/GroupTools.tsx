import { tr, quantity } from "./i18n";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { get, historyStep, useEditor } from "./editor";
import { deleteGroup, sameMembers, saveGroup } from "./groups";
import type { DancerGroup, Formation } from "./model";
import { CastList } from "./CrewManager";
import { Leave, MainAction, SheetBar } from "./Modal";
import { Button, Icon } from "./shared";
import "./marker-controls.css";
import "./named-groups.css";

export type GroupDraft = Omit<DancerGroup, "id"> & { id?: string };
type Notice = { text: string; undo?: boolean };

const count = (n: number) => quantity(n, "dancer");

export function defaultGroupName(groups: DancerGroup[] = []) {
  const names = new Set(groups.map((group) => group.name.toLowerCase()));
  let n = 1;
  while (names.has(tr("Group {0}", n).toLowerCase())) n++;
  return tr("Group {0}", n);
}

/** Who in the group the position tools will skip in this formation. */
export function restrictions(form: Formation, members: number[]) {
  const locked = members.filter((i) => form.locked?.[i]).length,
    waiting = members.filter((i) => form.wings?.[i]).length;
  return [
    locked && tr("{0} locked", locked),
    waiting && tr("{0} in a wing", waiting),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function GroupList({
  form,
  ids,
  onRecall,
  onNew,
  onEdit,
}: {
  form: Formation;
  ids: number[]; // In the order they were selected.
  onRecall: (members: number[]) => void;
  onNew: () => void;
  onEdit: (group: DancerGroup) => void;
}) {
  const dancers = useEditor((s) => s.data.dancers),
    groups = useEditor((s) => s.data.groups) ?? [];
  const names = (members: number[]) =>
    members.map((i) => dancers[i].name).join(", ");
  return (
    <>
      <Button
        id="newGroup"
        className="rows"
        symbol="plus"
        disabled={!ids.length}
        onClick={onNew}
      >
        <span>
          {tr("Save selection as a group")}
          <em>
            {ids.length ? names(ids) : tr("Select dancers on the stage first")}
          </em>
        </span>
      </Button>
      {groups.length ? (
        <ul className="markerList rows" aria-label={tr("Saved groups")}>
          {groups.map((group) => {
            const { id, name, members } = group,
              limits = restrictions(form, members);
            return (
              <li key={id}>
                <Button
                  id={"group-" + id}
                  className="markerJump"
                  onClick={() => onRecall([...members])}
                >
                  <i className="markerSign" aria-hidden>
                    <Icon name="users-round" />
                  </i>
                  <span>
                    <b>{name}</b>
                    <em>
                      {count(members.length)}
                      {limits && ` · ${limits}`}
                    </em>
                    <em>{names(members)}</em>
                  </span>
                </Button>
                <Button
                  id={"edit-group-" + id}
                  title={tr("Edit {0}", name)}
                  aria-label={tr("Edit {0}", name)}
                  symbol="pencil"
                  onClick={() => onEdit(group)}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hint">
          {tr(
            "Save dancers you often move together, then select them again with one tap in any formation. Groups are saved with the routine.",
          )}
        </p>
      )}
    </>
  );
}

export function GroupForm({
  initial,
  ids,
  onSaved,
  onDelete,
  onCancel,
}: {
  initial: GroupDraft;
  ids: number[];
  onSaved: (notice: Notice) => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const dancers = useEditor((s) => s.data.dancers);
  const [name, rename] = useState(initial.name),
    [members, replace] = useState(initial.members),
    [problem, refuse] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const updatable = ids.length > 0 && !sameMembers(members, ids);
  useLayoutEffect(() => {
    // The name is already filled in. On touch, the keyboard would cover
    // the list of dancers.
    if (!initial.id && matchMedia("(pointer: fine)").matches)
      field.current?.select();
  }, []);
  function save() {
    const before = get().data;
    const error = saveGroup({ id: initial.id, name, members });
    if (error) {
      refuse(error);
      field.current?.focus();
      return;
    }
    const changed = get().data !== before;
    onSaved({
      text: changed ? tr("Saved “{0}”.", name.trim()) : tr("Nothing changed."),
      undo: changed,
    });
  }
  return (
    <form
      id="groupForm"
      className="sheetForm"
      aria-labelledby="groupHeading"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <SheetBar
        id="groupHeading"
        title={initial.id ? tr("Edit group") : tr("New group")}
        out={
          <Leave id="groupBack" onClick={onCancel}>
            {tr("Cancel")}
          </Leave>
        }
      >
        <MainAction
          id="saveGroup"
          full={initial.id ? tr("Save changes") : tr("Save group")}
        >
          {tr("Save")}
        </MainAction>
      </SheetBar>
      <div className="sheetBody">
        <div className="rows field text">
          <label htmlFor="groupName">Name</label>
          <input
            id="groupName"
            ref={field}
            maxLength={80}
            autoComplete="off"
            enterKeyHint="done"
            value={name}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? "groupProblem" : undefined}
            onChange={(e) => {
              rename(e.target.value);
              refuse(null);
            }}
          />
          {problem && (
            <p id="groupProblem" className="problem" role="alert">
              {problem}
            </p>
          )}
        </div>
        <div className="part">
          <h3 aria-live="polite">
            {count(members.length)}
            {tr(", in this order")}
          </h3>
          <div className="rows">
            <CastList
              dancers={members.map((i) => dancers[i])}
              label={tr("Members")}
            />
          </div>
        </div>
        {initial.id && (
          <div className="part">
            <Button
              id="updateGroup"
              className="rows"
              symbol="users-round"
              disabled={!updatable}
              aria-describedby="updateGroupHint"
              onClick={() => replace(ids)}
            >
              {tr("Use current selection (")}
              {ids.length})
            </Button>
            <p className="hint" id="updateGroupHint">
              {!ids.length
                ? tr(
                    "To change the members, close this, select the dancers you want, then come back.",
                  )
                : updatable
                  ? tr("Replaces the members and their order once you save.")
                  : tr("The members match your current selection.")}
            </p>
          </div>
        )}
        {initial.id && (
          <Button
            id="deleteGroup"
            className="rows danger"
            symbol="trash-2"
            onClick={onDelete}
          >
            {tr("Delete group")}
          </Button>
        )}
      </div>
    </form>
  );
}

function GroupDialog({
  form,
  ids,
  opener,
  onRecall,
  onClose,
}: {
  form: Formation;
  ids: number[];
  opener: RefObject<HTMLButtonElement | null>;
  onRecall: (members: number[]) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    focusNext = useRef("");
  const [draft, begin] = useState<GroupDraft | null>(null),
    [notice, notify] = useState<Notice | null>(null);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    // If focus falls back to the page, its shortcuts still have to wait.
    function guard(e: KeyboardEvent) {
      if (!dialog.current?.contains(e.target as Node)) e.stopPropagation();
    }
    window.addEventListener("keydown", guard, true);
    return () => window.removeEventListener("keydown", guard, true);
  }, []);
  useLayoutEffect(() => {
    if (draft || !focusNext.current) return;
    (
      document.getElementById(focusNext.current) ??
      document.getElementById("closeGroups")
    )?.focus();
    focusNext.current = "";
  });
  function close() {
    dialog.current?.close();
    // Safari doesn't focus tapped buttons, so it has nothing to restore.
    opener.current?.focus();
  }
  function start(next: GroupDraft) {
    notify(null);
    begin(next);
  }
  function back(focus: string, news: Notice | null = null) {
    focusNext.current = focus;
    notify(news);
    begin(null);
  }
  const cancel = () => back(draft?.id ? "edit-group-" + draft.id : "newGroup");
  return (
    <dialog
      id="groupDialog"
      ref={dialog}
      aria-labelledby="groupHeading"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        if (!draft) return;
        e.preventDefault();
        cancel();
      }}
      onClose={onClose}
    >
      {draft ? (
        <GroupForm
          initial={draft}
          ids={ids}
          onSaved={(news) =>
            back(draft.id ? "group-" + draft.id : "newGroup", news)
          }
          onDelete={() => {
            deleteGroup(draft.id!);
            back("undoGroup", {
              text: tr("Deleted “{0}”.", draft.name),
              undo: true,
            });
          }}
          onCancel={cancel}
        />
      ) : (
        <>
          <SheetBar id="groupHeading" title={tr("Groups")}>
            <MainAction id="closeGroups" type="button" onClick={close}>
              {tr("Done")}
            </MainAction>
          </SheetBar>
          <div className="sheetBody">
            <GroupList
              form={form}
              ids={ids}
              onRecall={(members) => {
                onRecall(members);
                close();
              }}
              onNew={() =>
                start({
                  name: defaultGroupName(get().data.groups),
                  members: ids,
                })
              }
              onEdit={start}
            />
          </div>
        </>
      )}
      <div className="sheetNote">
        <p role="status">{notice?.text}</p>
        {notice?.undo && (
          <Button
            id="undoGroup"
            symbol="undo-2"
            onClick={() => {
              historyStep();
              back("closeGroups", { text: tr("Undone.") });
            }}
          >
            {tr("Undo")}
          </Button>
        )}
      </div>
    </dialog>
  );
}

/** Saves the selection as a named group and brings saved groups back. */
export function GroupPicker({
  form,
  ids,
  disabled,
  onRecall,
}: {
  form: Formation;
  ids: number[];
  disabled: boolean;
  onRecall: (members: number[]) => void;
}) {
  const [open, show] = useState(false),
    saved = useEditor((s) => s.data.groups?.length ?? 0),
    opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        id="groups"
        ref={opener}
        title={tr("Select or save a group")}
        aria-label={tr("Groups") + (saved ? tr(", {0} saved", saved) : "")}
        aria-haspopup="dialog"
        aria-expanded={open}
        symbol="users-round"
        disabled={disabled}
        onClick={() => show(true)}
      >
        <span>{tr("Groups")}</span>
      </Button>
      {/* Outside the toolbar, whose styles would reach its buttons. */}
      {open &&
        createPortal(
          <GroupDialog
            form={form}
            ids={ids}
            opener={opener}
            onRecall={onRecall}
            onClose={() => show(false)}
          />,
          document.body,
        )}
    </>
  );
}
