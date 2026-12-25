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
import { Button, Mini } from "./shared";
import "./preset-library.css";

type Mode = "preview" | "rename" | "delete";
type Failure = { at: "new" | number; text: string };
const maxPositions = 60;

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
// Matches how storage compares names.
const nameKey = (name: string) => name.trim().normalize().toLowerCase();
export function presetNameProblem(
  name: string,
  presets: Preset[],
  own?: number,
) {
  const length = name.trim().length;
  if (!length) return "Enter a name for the preset.";
  if (length > 80) return `Use up to 80 characters. This name has ${length}.`;
  const taken = presets.find(
    (preset) => preset.id !== own && nameKey(preset.name) === nameKey(name),
  );
  return taken
    ? `A preset called “${taken.name}” already exists. Choose another name.`
    : null;
}
export function presetFailure(error: unknown) {
  // Browser and database errors have their own names and technical messages.
  return error instanceof Error && error.name === "Error"
    ? error.message
    : "Could not change the saved presets. Check that this browser allows storage and has free space, then try again.";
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
    waiting && (locked ? waiting : count(waiting, "dancer")) + " in the wings",
  ]
    .filter(Boolean)
    .join(" and ");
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
    them = off === 1 ? "one" : "them";
  return (
    `“${preset.name}” has ${count(needed, "position")}, but “${form.name}” has ${count(free, "unlocked dancer")} onstage. ` +
    (free > needed
      ? `Lock ${who} or send ${them} to a wing first.`
      : others >= off
        ? `Unlock ${who} or bring ${them} back from a wing first.`
        : `The cast needs at least ${count(needed, "dancer")}.`)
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
    <p className="presetProblem" id={id} role="alert">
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
    <div className="presetName">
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
  const dancers = preset.points.map(() => ({ name: "", color: "var(--accent)" }));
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
        <div className="presetPreview">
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
            <p
              id={key + "-note"}
              className={blocked ? "presetProblem" : "hint"}
            >
              {blocked ??
                (same
                  ? `“${form.name}” already uses these positions.`
                  : `Moves ${count(preset.points.length, "dancer")} in “${form.name}”, keeping trips short.` +
                    (held ? ` Leaves ${held} in place.` : ""))}
            </p>
            {!blocked && !same && (
              <Button symbol="play" onClick={() => replay(play + 1)}>
                Preview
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
          Apply to current formation
        </Button>
        <div className="presetActions">
          <Button
            id={key + "-rename"}
            symbol="pencil"
            onClick={() => {
              setName(preset.name);
              setProblem(null);
              onMode("rename", key + "-name");
            }}
          >
            Rename
          </Button>
          <Button
            id={key + "-delete"}
            className="danger"
            symbol="trash-2"
            onClick={() => onMode("delete", key + "-cancel")}
          >
            Delete
          </Button>
        </div>
      </>
    );
  }
  return (
    <li>
      <Button
        id={key}
        className="presetToggle"
        symbol={mode ? "chevron-down" : "chevron-right"}
        aria-expanded={!!mode}
        aria-controls={mode ? key + "-details" : undefined}
        onClick={() => onMode(mode ? null : "preview")}
      >
        <Spots data={data} preset={preset} />
        <span>
          <b>{preset.name}</b>
          <em>{count(preset.points.length, "position")}</em>
        </span>
      </Button>
      {mode && (
        <div
          id={key + "-details"}
          className="presetDetails"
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
            <div role="group" aria-label={`Rename ${preset.name}`}>
              <NameField
                id={key + "-name"}
                label="New preset name"
                value={name}
                problem={problem ?? failure}
                onChange={(value) => {
                  setName(value);
                  setProblem(null);
                }}
                onEnter={rename}
              />
              <div className="presetActions">
                <Button onClick={cancel}>Cancel</Button>
                <Button className="primary" onClick={rename}>
                  Save name
                </Button>
              </div>
            </div>
          )}
          {mode === "delete" && (
            <div
              role="group"
              className="presetConfirm"
              aria-labelledby={key + "-question"}
              aria-describedby={key + "-effect"}
            >
              <b id={key + "-question"}>Delete “{preset.name}”?</b>
              <p id={key + "-effect"}>
                This removes the preset from this device and can’t be undone.
                Formations that used it keep their positions.
              </p>
              <Problem text={failure} />
              <div className="presetActions">
                <Button id={key + "-cancel"} onClick={cancel}>
                  Cancel
                </Button>
                <Button className="danger" symbol="trash-2" onClick={onDelete}>
                  Delete preset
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
          `Saved “${name.trim()}” with ${count(points.length, "position")}.`,
        );
      },
    );
  }
  const failedPreset = presets?.find((preset) => preset.id === failure?.at);
  return (
    <div className="presets" role="group" aria-labelledby="presetsHeading">
      <h3 id="presetsHeading" tabIndex={-1}>
        Saved presets
      </h3>
      <div className="presetSave">
        <NameField
          id="presetName"
          label="Save the current positions as"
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
          symbol="plus"
          disabled={!savable}
          aria-describedby="presetScope"
          onClick={save}
        >
          Save preset
        </Button>
      </div>
      <p className="hint" id="presetScope">
        {!points.length
          ? "Unlock a dancer or bring one back from the wings to save positions."
          : !savable
            ? `A preset holds up to ${maxPositions} positions. This formation has ${points.length}.`
            : `Keeps ${count(points.length, "position")} on this device for any project.` +
              (held ? ` Leaves out ${held}.` : "") +
              " Names, times and paths aren’t included."}
      </p>
      <p className="presetNotice" role="status">
        {notice}
      </p>
      {/* The preset this was about is gone, so its own place is too. */}
      {typeof failure?.at === "number" && !failedPreset && (
        <Problem text={failure.text} />
      )}
      {unread && (
        <div className="presetUnread">
          <Problem text="Could not read the saved presets on this device." />
          <Button symbol="rotate-ccw" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      )}
      {!presets ? (
        !unread && <p className="hint">Loading saved presets…</p>
      ) : presets.length ? (
        <ul className="presetList" aria-label="Saved presets">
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
                    notify(`Renamed “${preset.name}” to “${next}”.`);
                  },
                )
              }
              onDelete={() =>
                void run(
                  preset.id,
                  () => deletePreset(preset.id),
                  () => {
                    change(preset.id, null, "presetsHeading");
                    notify(`Deleted “${preset.name}”.`);
                  },
                )
              }
            />
          ))}
        </ul>
      ) : (
        !unread && (
          <p className="presetEmpty">
            No presets saved yet. Name the current positions above to reuse
            them in any formation.
          </p>
        )
      )}
    </div>
  );
}
