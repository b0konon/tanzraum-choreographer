import { tr } from "./i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { edit, get, useEditor } from "./editor";
import { stageSettings } from "./formations";
import type { Routine, Stage } from "./model";
import { Button, Icon, Mini } from "./shared";
import { stageLimits, stageSize } from "./StageFields";
import {
  copyStage,
  deleteStage,
  listStages,
  renameStage,
  sameStage,
  saveStage,
  stageNameProblem,
  stageProblem,
  updateStage,
  type SavedStage,
} from "./stages";

type Mode = "preview" | "rename" | "update" | "delete";
type Failure = { at: "new" | number; text: string };

export function stageFailure(error: unknown) {
  // Browser and database errors have their own names and technical messages.
  return error instanceof Error && error.name === "Error"
    ? error.message
    : tr(
        "Could not change the saved stages. Check that this browser allows storage and has free space, then try again.",
      );
}
/** Copies the settings into the open routine as one undo step. */
export function applyStage(saved: SavedStage) {
  if (sameStage(stageSettings(get().data), saved.stage)) return;
  edit((d) => {
    d.stage = copyStage(saved.stage);
  });
}

function Problem({ id, text }: { id?: string; text?: string | null }) {
  return text ? (
    <p className="problem" id={id} role="alert">
      {text}
    </p>
  ) : null;
}
// This sits inside the dialog's form, so Enter must save the name here
// instead of submitting the dialog. The field has no name or constraints
// for the same reason: it can't add to or block the dialog's own fields.
function NameField({
  id,
  label,
  value,
  problem,
  onChange,
  onEnter,
}: {
  id: string;
  label: string;
  value: string;
  problem?: string | null;
  onChange: (value: string) => void;
  onEnter: () => void;
}) {
  return (
    <div className="field text">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        autoComplete="off"
        enterKeyHint="done"
        value={value}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? id + "Problem" : undefined}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          if (!e.repeat) onEnter();
        }}
      />
      <Problem id={id + "Problem"} text={problem} />
    </div>
  );
}
function Settings({ stage, label }: { stage: Stage; label?: string }) {
  return (
    <p className="stageSettings">
      {label && <span>{label}</span>}
      <b>{stageSize(stage)}</b> {stageLimits(stage)}
    </p>
  );
}

export function StageEntry({
  saved,
  stages,
  data,
  index,
  settings,
  mode,
  failure,
  onMode,
  onApply,
  onRename,
  onUpdate,
  onDelete,
}: {
  saved: SavedStage;
  stages: SavedStage[];
  data: Routine;
  index: number;
  /** What the dialog's fields hold, valid or not. */
  settings: Stage;
  mode: Mode | null;
  failure?: string;
  /** Focus names the control to return to, by its id. */
  onMode: (mode: Mode | null, focus?: string) => void;
  onApply: () => void;
  onRename: (name: string) => void;
  onUpdate: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(saved.name),
    [problem, setProblem] = useState<string | null>(null);
  const key = "stage-" + saved.id,
    form = data.forms[index],
    applied = sameStage(stageSettings(data), saved.stage),
    invalid = !!stageProblem(settings),
    same = sameStage(settings, saved.stage);
  function rename() {
    if (name.trim() === saved.name) return onMode("preview", key + "-rename");
    const found = stageNameProblem(name, stages, saved.id);
    setProblem(found);
    if (found) document.getElementById(key + "-name")?.focus();
    else onRename(name.trim());
  }
  const cancel = () => onMode("preview", `${key}-${mode}`);
  return (
    <li className="entry">
      <Button
        id={key}
        className="stageToggle"
        aria-expanded={!!mode}
        aria-controls={mode ? key + "-details" : undefined}
        onClick={() => onMode(mode ? null : "preview")}
      >
        <span>
          <b>{saved.name}</b>
          <em>
            {stageSize(saved.stage)} · {stageLimits(saved.stage)}
          </em>
        </span>
        <Icon name={mode ? "chevron-down" : "chevron-right"} />
      </Button>
      {mode && (
        <div
          id={key + "-details"}
          className="details"
          onKeyDown={(e) => {
            // Step back first. The next Escape closes the dialog.
            if (e.key !== "Escape" || mode === "preview") return;
            if (e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.stopPropagation();
            cancel();
          }}
        >
          {mode === "preview" && (
            <>
              <div className="entryPreview">
                <Mini
                  data={{ ...data, stage: saved.stage }}
                  points={form.points}
                  wings={form.wings}
                />
                <p className="hint" id={key + "-note"}>
                  {applied
                    ? tr("This project already uses these settings.")
                    : tr(
                        "“{0}” on this stage. Dancers keep their place as a share of the floor, so distances and warnings change.",
                        form.name,
                      )}
                </p>
              </div>
              <Problem text={failure} />
              <Button
                id={key + "-apply"}
                className="primary"
                symbol="check"
                disabled={applied}
                aria-describedby={key + "-note"}
                onClick={onApply}
              >
                {tr("Apply to this project")}
              </Button>
              <div className="actions">
                <Button
                  id={key + "-rename"}
                  symbol="pencil"
                  onClick={() => {
                    setName(saved.name);
                    setProblem(null);
                    onMode("rename", key + "-name");
                  }}
                >
                  {tr("Rename")}
                </Button>
                <Button
                  id={key + "-update"}
                  symbol="settings-2"
                  disabled={same || invalid}
                  aria-describedby={
                    same || invalid ? key + "-update-note" : undefined
                  }
                  onClick={() => onMode("update", key + "-cancel")}
                >
                  {tr("Update from fields")}
                </Button>
                <Button
                  id={key + "-delete"}
                  className="danger"
                  symbol="trash-2"
                  onClick={() => onMode("delete", key + "-cancel")}
                >
                  {tr("Delete")}
                </Button>
              </div>
              {(same || invalid) && (
                <p className="hint" id={key + "-update-note"}>
                  {same
                    ? tr(
                        "To update this saved stage, change the fields at the top first.",
                      )
                    : tr(
                        "To update this saved stage, correct the fields at the top first.",
                      )}
                </p>
              )}
            </>
          )}
          {mode === "rename" && (
            <div role="group" aria-label={tr("Rename {0}", saved.name)}>
              <NameField
                id={key + "-name"}
                label={tr("New stage name")}
                value={name}
                problem={problem ?? failure}
                onChange={(value) => {
                  setName(value);
                  setProblem(null);
                }}
                onEnter={rename}
              />
              <div className="actions">
                <Button onClick={cancel}>{tr("Cancel")}</Button>
                <Button className="primary" onClick={rename}>
                  {tr("Save name")}
                </Button>
              </div>
            </div>
          )}
          {(mode === "update" || mode === "delete") && (
            <div
              role="group"
              className="confirm"
              aria-labelledby={key + "-question"}
              aria-describedby={key + "-effect"}
            >
              <b id={key + "-question"}>
                {mode === "delete"
                  ? tr("Delete “{0}”?", saved.name)
                  : tr("Replace the settings in “{0}”?", saved.name)}
              </b>
              <div id={key + "-effect"}>
                {mode === "update" && (
                  <>
                    <Settings label={tr("Now")} stage={saved.stage} />
                    <Settings label={tr("New")} stage={settings} />
                  </>
                )}
                <p>
                  {mode === "delete" &&
                    tr("This removes the saved stage from this device.") + " "}
                  {tr(
                    "This can’t be undone. Projects that used it keep their settings.",
                  )}
                </p>
              </div>
              <Problem text={failure} />
              <div className="actions">
                <Button id={key + "-cancel"} onClick={cancel}>
                  {tr("Cancel")}
                </Button>
                {mode === "delete" ? (
                  <Button
                    className="danger"
                    symbol="trash-2"
                    onClick={onDelete}
                  >
                    {tr("Delete stage")}
                  </Button>
                ) : (
                  <Button
                    className="primary"
                    disabled={same || invalid}
                    onClick={onUpdate}
                  >
                    {tr("Replace settings")}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function StageLibrary({ settings }: { settings: Stage }) {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index);
  const [stages, show] = useState<SavedStage[] | null>(null),
    [unread, setUnread] = useState(false),
    [name, setName] = useState(""),
    [opened, openStage] = useState<{ id: number; mode: Mode } | null>(null),
    [failure, fail] = useState<Failure | null>(null),
    [notice, notify] = useState("");
  const busy = useRef(false),
    focusNext = useRef("");
  const invalid = stageProblem(settings);
  async function refresh() {
    try {
      show(await listStages());
      setUnread(false);
    } catch {
      setUnread(true);
    }
  }
  useEffect(() => void refresh(), []);
  useLayoutEffect(() => {
    if (!focusNext.current) return;
    const target = document.getElementById(focusNext.current);
    focusNext.current = "";
    target?.focus();
    if (target instanceof HTMLInputElement) target.select();
  });
  function change(id: number, mode: Mode | null, focus = "") {
    focusNext.current = focus;
    fail(null);
    notify("");
    openStage(mode && { id, mode });
  }
  // Runs one change at a time, so a double tap can't save twice.
  async function run(
    at: "new" | number,
    action: () => Promise<unknown>,
    done: () => void,
  ) {
    if (busy.current) return;
    busy.current = true;
    fail(null);
    notify("");
    try {
      await action();
      await refresh();
      done();
    } catch (error) {
      await refresh();
      fail({ at, text: stageFailure(error) });
    } finally {
      busy.current = false;
    }
  }
  function save() {
    if (invalid) return;
    const found = stageNameProblem(name, stages ?? []);
    if (found) {
      notify("");
      fail({ at: "new", text: found });
      return document.getElementById("stageName")?.focus();
    }
    void run(
      "new",
      () => saveStage(name, settings),
      () => {
        setName("");
        notify(tr("Saved “{0}”.", name.trim()));
      },
    );
  }
  const failedStage = stages?.find(({ id }) => id === failure?.at);
  return (
    <div className="part" role="group" aria-labelledby="stagesHeading">
      <h3 id="stagesHeading" tabIndex={-1}>
        {tr("Saved stages")}
      </h3>
      <div className="rows saveAs">
        <NameField
          id="stageName"
          label={tr("Save the settings above as")}
          value={name}
          problem={failure?.at === "new" ? failure.text : null}
          onChange={(value) => {
            setName(value);
            if (failure?.at === "new") fail(null);
          }}
          onEnter={save}
        />
        <Button
          id="saveStage"
          className="soft"
          disabled={!!invalid}
          aria-describedby="stageScope"
          onClick={save}
        >
          {tr("Save for reuse")}
        </Button>
      </div>
      <p className="hint" id="stageScope">
        {invalid ??
          tr(
            "Keeps the size, max speed and min gap on this device for any project. Saving here doesn't change this one.",
          )}
      </p>
      <p className="notice" role="status">
        {notice}
      </p>
      {/* The stage this was about is gone, so its own place is too. */}
      {typeof failure?.at === "number" && !failedStage && (
        <Problem text={failure.text} />
      )}
      {unread && (
        <div className="offer">
          <Problem
            text={tr("Could not read the saved stages on this device.")}
          />
          <Button
            className="soft"
            symbol="rotate-ccw"
            onClick={() => void refresh()}
          >
            {tr("Try again")}
          </Button>
        </div>
      )}
      {!stages ? (
        !unread && <p className="hint">{tr("Loading saved stages…")}</p>
      ) : stages.length ? (
        <ul className="rows" aria-label={tr("Saved stages")}>
          {stages.map((saved) => (
            <StageEntry
              key={saved.id}
              saved={saved}
              stages={stages}
              data={data}
              index={index}
              settings={settings}
              mode={opened?.id === saved.id ? opened.mode : null}
              failure={failure?.at === saved.id ? failure.text : undefined}
              onMode={(mode, focus) => change(saved.id, mode, focus)}
              onApply={() => applyStage(saved)}
              onRename={(next) =>
                void run(
                  saved.id,
                  () => renameStage(saved.id, next),
                  () => {
                    change(saved.id, "preview", `stage-${saved.id}-rename`);
                    notify(tr("Renamed “{0}” to “{1}”.", saved.name, next));
                  },
                )
              }
              onUpdate={() =>
                void run(
                  saved.id,
                  () => updateStage(saved.id, settings),
                  () => {
                    change(saved.id, "preview", "stage-" + saved.id);
                    notify(tr("Updated “{0}”.", saved.name));
                  },
                )
              }
              onDelete={() =>
                void run(
                  saved.id,
                  () => deleteStage(saved.id),
                  () => {
                    change(saved.id, null, "stagesHeading");
                    notify(tr("Deleted “{0}”.", saved.name));
                  },
                )
              }
            />
          ))}
        </ul>
      ) : (
        !unread && (
          <p className="nothing rows">
            {tr(
              "No stages saved yet. Name the settings above to reuse them in any project.",
            )}
          </p>
        )
      )}
    </div>
  );
}
