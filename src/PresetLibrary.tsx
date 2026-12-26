import { tr, quantity } from "./i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { edit, get, useEditor } from "./editor";
import { stageSettings } from "./formations";
import type { Formation, Routine } from "./model";
import {
  deletePreset,
  listPresets,
  presetPlan,
  savePreset,
  type Preset,
} from "./presets";
import { movable, onStage } from "./selection";
import { Button, Icon, Mini } from "./shared";

type Mode = "preview" | "rename" | "delete";
type Failure = { at: "new" | number; text: string };
const maxPositions = 60;

const count = quantity;
// Matches how storage compares names.
const nameKey = (name: string) => name.trim().normalize().toLowerCase();
export function presetNameProblem(
  name: string,
  presets: Preset[],
  own?: number,
) {
  const length = name.trim().length;
  if (!length) return tr("Enter a name for the preset.");
  if (length > 80)
    return tr("Use up to 80 characters. This name has {0}.", length);
  const taken = presets.find(
    (preset) => preset.id !== own && nameKey(preset.name) === nameKey(name),
  );
  return taken
    ? tr(
        "A preset called “{0}” already exists. Choose another name.",
        taken.name,
      )
    : null;
}
export function presetFailure(error: unknown) {
  // Browser and database errors have their own names and technical messages.
  return error instanceof Error && error.name === "Error"
    ? error.message
    : tr(
        "Could not change the saved presets. Check that this browser allows storage and has free space, then try again.",
      );
}

/** Who a preset can place, and who it leaves alone. */
function groups(form: Formation) {
  const free = movable(form, [...form.points.keys()]),
    onstage = onStage(form).length;
  return {
    free,
    locked: onstage - free.length,
    waiting: form.points.length - onstage,
  };
}
/** Such as "1 locked dancer and 2 in the wings". Empty if a preset can place everyone. */
function heldBack(form: Formation) {
  const { locked, waiting } = groups(form);
  return [
    locked && count(locked, "locked dancer"),
    waiting &&
      (locked ? waiting : count(waiting, "dancer")) + " " + tr("in the wings"),
  ]
    .filter(Boolean)
    .join(" " + tr("and") + " ");
}
export function savedPoints(form: Formation) {
  return groups(form).free.map((i) => form.points[i]);
}
/** Says why a preset with another number of positions can't be used, and what would help. */
export function mismatch(form: Formation, preset: Preset) {
  const free = groups(form).free.length,
    needed = preset.points.length,
    off = Math.abs(free - needed),
    others = form.points.length - free;
  if (!off) return null;
  const who = count(off, "dancer"),
    them = tr(off === 1 ? "one" : "them");
  return (
    tr(
      "“{0}” has {1}, but “{2}” has {3} onstage.",
      preset.name,
      count(needed, "position"),
      form.name,
      count(free, "unlocked dancer"),
    ) +
    " " +
    (free > needed
      ? tr("Lock {0} or send {1} to a wing first.", who, them)
      : others >= off
        ? tr("Unlock {0} or bring {1} back from a wing first.", who, them)
        : tr("The cast needs at least {0}.", count(needed, "dancer")))
  );
}
export function applyPreset(preset: Preset): string | null {
  const { data, index } = get(),
    { points, error } = presetPlan(
      data.forms[index],
      stageSettings(data),
      preset,
    );
  if (!error)
    edit((d, i) => {
      d.forms[i].points = points;
    });
  return error;
}

function Problem({ id, text }: { id?: string; text?: string | null }) {
  return text ? (
    <p className="problem" id={id} role="alert">
      {text}
    </p>
  ) : null;
}
// This sits inside the dialog's form, so Enter must save the preset here
// instead of submitting the dialog.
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
/** The saved spots alone, before anyone is assigned to them. */
function Spots({ data, preset }: { data: Routine; preset: Preset }) {
  const dancers = preset.points.map(() => ({
    name: "",
    color: "var(--accent)",
  }));
  return <Mini data={{ ...data, dancers }} points={preset.points} />;
}

export function PresetEntry({
  preset,
  presets,
  data,
  index,
  mode,
  failure,
  onMode,
  onApply,
  onRename,
  onDelete,
}: {
  preset: Preset;
  presets: Preset[];
  data: Routine;
  index: number;
  mode: Mode | null;
  failure?: string;
  /** Focus names the control to return to, by its id. */
  onMode: (mode: Mode | null, focus?: string) => void;
  onApply: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(preset.name),
    [problem, setProblem] = useState<string | null>(null),
    [play, replay] = useState(0);
  const key = "preset-" + preset.id;
  function rename() {
    if (name.trim() === preset.name) return onMode("preview", key + "-rename");
    const found = presetNameProblem(name, presets, preset.id);
    setProblem(found);
    if (found) document.getElementById(key + "-name")?.focus();
    else onRename(name.trim());
  }
  const cancel = () => onMode("preview", `${key}-${mode}`);
  function preview() {
    const form = data.forms[index],
      { points, error } = presetPlan(form, stageSettings(data), preset),
      blocked = mismatch(form, preset) ?? error,
      same = points.every(([x, y], i) => {
        const [a, b] = form.points[i];
        return x === a && y === b;
      }),
      held = heldBack(form);
    return (
      <>
        <div className="entryPreview">
          {blocked ? (
            <Spots data={data} preset={preset} />
          ) : (
            <Mini
              key={play}
              data={data}
              points={points}
              wings={form.wings}
              from={play ? form.points : undefined}
              duration={1.5}
            />
          )}
          <div>
            <p id={key + "-note"} className={blocked ? "problem" : "hint"}>
              {blocked ??
                (same
                  ? tr("“{0}” already uses these positions.", form.name)
                  : tr(
                      "Moves {0} in “{1}”, keeping trips short.",
                      count(preset.points.length, "dancer"),
                      form.name,
                    ) + (held ? " " + tr("Leaves {0} in place.", held) : ""))}
            </p>
            {!blocked && !same && (
              <Button
                className="soft"
                symbol="play"
                onClick={() => replay(play + 1)}
              >
                {tr("Preview")}
              </Button>
            )}
          </div>
        </div>
        <Problem text={failure} />
        <Button
          id={key + "-apply"}
          className="primary"
          symbol="check"
          disabled={!!blocked || same}
          aria-describedby={key + "-note"}
          onClick={onApply}
        >
          {tr("Apply to current formation")}
        </Button>
        <div className="actions">
          <Button
            id={key + "-rename"}
            symbol="pencil"
            onClick={() => {
              setName(preset.name);
              setProblem(null);
              onMode("rename", key + "-name");
            }}
          >
            {tr("Rename")}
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
      </>
    );
  }
  return (
    <li className="entry">
      <Button
        id={key}
        className="presetToggle"
        aria-expanded={!!mode}
        aria-controls={mode ? key + "-details" : undefined}
        onClick={() => onMode(mode ? null : "preview")}
      >
        <Spots data={data} preset={preset} />
        <span>
          <b>{preset.name}</b>
          <em>{count(preset.points.length, "position")}</em>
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
          {mode === "preview" && preview()}
          {mode === "rename" && (
            <div role="group" aria-label={tr("Rename {0}", preset.name)}>
              <NameField
                id={key + "-name"}
                label={tr("New preset name")}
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
          {mode === "delete" && (
            <div
              role="group"
              className="confirm"
              aria-labelledby={key + "-question"}
              aria-describedby={key + "-effect"}
            >
              <b id={key + "-question"}>
                {tr("Delete “")}
                {preset.name}”?
              </b>
              <p id={key + "-effect"}>
                {tr(
                  "This removes the preset from this device and can’t be undone. Formations that used it keep their positions.",
                )}
              </p>
              <Problem text={failure} />
              <div className="actions">
                <Button id={key + "-cancel"} onClick={cancel}>
                  {tr("Cancel")}
                </Button>
                <Button className="danger" symbol="trash-2" onClick={onDelete}>
                  {tr("Delete preset")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function PresetLibrary() {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    form = data.forms[index];
  const [presets, show] = useState<Preset[] | null>(null),
    [unread, setUnread] = useState(false),
    [name, setName] = useState(""),
    [opened, openPreset] = useState<{ id: number; mode: Mode } | null>(null),
    [failure, fail] = useState<Failure | null>(null),
    [notice, notify] = useState("");
  const busy = useRef(false),
    focusNext = useRef("");
  const points = savedPoints(form),
    held = heldBack(form),
    savable = points.length > 0 && points.length <= maxPositions;
  async function refresh() {
    try {
      show(await listPresets());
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
    openPreset(mode && { id, mode });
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
      fail({ at, text: presetFailure(error) });
    } finally {
      busy.current = false;
    }
  }
  function save() {
    if (!savable) return;
    const found = presetNameProblem(name, presets ?? []);
    if (found) {
      notify("");
      fail({ at: "new", text: found });
      return document.getElementById("presetName")?.focus();
    }
    void run(
      "new",
      () => savePreset(name.trim(), points),
      () => {
        setName("");
        notify(
          tr(
            "Saved “{0}” with {1}.",
            name.trim(),
            count(points.length, "position"),
          ),
        );
      },
    );
  }
  const failedPreset = presets?.find((preset) => preset.id === failure?.at);
  return (
    <div className="part" role="group" aria-labelledby="presetsHeading">
      <h3 id="presetsHeading" tabIndex={-1}>
        {tr("Saved presets")}
      </h3>
      <div className="rows saveAs">
        <NameField
          id="presetName"
          label={tr("Save the current positions as")}
          value={name}
          problem={failure?.at === "new" ? failure.text : null}
          onChange={(value) => {
            setName(value);
            if (failure?.at === "new") fail(null);
          }}
          onEnter={save}
        />
        <Button
          id="savePreset"
          className="soft"
          disabled={!savable}
          aria-describedby="presetScope"
          onClick={save}
        >
          {tr("Save preset")}
        </Button>
      </div>
      <p className="hint" id="presetScope">
        {!points.length
          ? tr(
              "Unlock a dancer or bring one back from the wings to save positions.",
            )
          : !savable
            ? tr(
                "A preset holds up to {0} positions. This formation has {1}.",
                maxPositions,
                points.length,
              )
            : tr(
                "Keeps {0} on this device for any project.",
                count(points.length, "position"),
              ) +
              (held ? " " + tr("Leaves out {0}.", held) : "") +
              " " +
              tr("Names, times and paths aren’t included.")}
      </p>
      <p className="notice" role="status">
        {notice}
      </p>
      {/* The preset this was about is gone, so its own place is too. */}
      {typeof failure?.at === "number" && !failedPreset && (
        <Problem text={failure.text} />
      )}
      {unread && (
        <div className="offer">
          <Problem
            text={tr("Could not read the saved presets on this device.")}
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
      {!presets ? (
        !unread && <p className="hint">{tr("Loading saved presets…")}</p>
      ) : presets.length ? (
        <ul className="rows" aria-label={tr("Saved presets")}>
          {presets.map((preset) => (
            <PresetEntry
              key={preset.id}
              preset={preset}
              presets={presets}
              data={data}
              index={index}
              mode={opened?.id === preset.id ? opened.mode : null}
              failure={failure?.at === preset.id ? failure.text : undefined}
              onMode={(mode, focus) => change(preset.id, mode, focus)}
              onApply={() => {
                const text = applyPreset(preset);
                if (text) fail({ at: preset.id, text });
              }}
              onRename={(next) =>
                void run(
                  preset.id,
                  () => savePreset(next, preset.points, preset.id),
                  () => {
                    change(preset.id, "preview", `preset-${preset.id}-rename`);
                    notify(tr("Renamed “{0}” to “{1}”.", preset.name, next));
                  },
                )
              }
              onDelete={() =>
                void run(
                  preset.id,
                  () => deletePreset(preset.id),
                  () => {
                    change(preset.id, null, "presetsHeading");
                    notify(tr("Deleted “{0}”.", preset.name));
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
              "No presets saved yet. Name the current positions above to reuse them in any formation.",
            )}
          </p>
        )
      )}
    </div>
  );
}
