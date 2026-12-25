import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEditor } from "./editor";
import type { Routine } from "./model";
import { Button } from "./shared";
import { library, type Crew } from "./storage";
import "./crews.css";

type Cast = Routine["dancers"];
type Mode = "preview" | "rename" | "update" | "delete";
type Failure = { at: "list" | "new" | number; text: string };
const maxDancers = 60;

export const dancerCount = (n: number) => `${n} dancer${n === 1 ? "" : "s"}`;
// Matches how storage compares names.
const nameKey = (name: string) => name.trim().normalize().toLowerCase();
export function crewNameProblem(name: string, crews: Crew[], own?: number) {
  const length = name.trim().length;
  if (!length) return "Enter a name for the crew.";
  if (length > 80)
    return `Use up to 80 characters. This name has ${length}.`;
  const taken = crews.find(
    (crew) => crew.id !== own && nameKey(crew.name) === nameKey(name),
  );
  if (!taken) return null;
  return (
    `A crew called “${taken.name}” already exists. Choose another name` +
    (own === undefined ? ", or open that crew to update it." : ".")
  );
}
// Storage trims dancer names.
export const sameCast = (a: Cast, b: Cast) =>
  a.length === b.length &&
  a.every(
    ({ name, color }, i) =>
      name.trim() === b[i].name.trim() &&
      color.toLowerCase() === b[i].color.toLowerCase(),
  );
// Another tab may have changed the crew since it was listed, so each edit
// carries over the other half from storage. Storage refuses deleted crews.
const latest = async (crew: Crew) =>
  (await library.listCrews()).find(({ id }) => id === crew.id) ?? crew;
export const renameCrew = async (crew: Crew, name: string) =>
  library.saveCrew(name, (await latest(crew)).dancers, crew.id);
export const updateCrew = async (crew: Crew, cast: Cast) =>
  library.saveCrew((await latest(crew)).name, cast, crew.id);
export function failureText(error: unknown) {
  // Browser and database errors have their own names and technical messages.
  return error instanceof Error && error.name === "Error"
    ? error.message
    : "Could not change the saved crews. Check that this browser allows storage and has free space, then try again.";
}
function day(updated: number) {
  const date = new Date(updated);
  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
}

function Problem({ id, text }: { id?: string; text?: string | null }) {
  return text ? (
    <p className="crewProblem" id={id} role="alert">
      {text}
    </p>
  ) : null;
}
// This sits inside the dialog's form, so Enter must save the crew here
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
    <div className="crewName">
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
function CastList({ dancers, label }: { dancers: Cast; label: string }) {
  return (
    <ol className="crewCast" aria-label={label}>
      {dancers.map(({ name, color }, i) => (
        <li key={i}>
          <i style={{ background: color }} aria-hidden />
          <span>
            {i + 1}. {name}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function CrewEntry({
  crew,
  crews,
  cast,
  mode,
  failure,
  onMode,
  onRename,
  onUpdate,
  onDelete,
}: {
  crew: Crew;
  crews: Crew[];
  cast: Cast;
  mode: Mode | null;
  failure?: string;
  /** Focus names the control to return to, by its id. */
  onMode: (mode: Mode | null, focus?: string) => void;
  onRename: (name: string) => void;
  onUpdate: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(crew.name),
    [problem, setProblem] = useState<string | null>(null);
  const key = "crew-" + crew.id,
    same = sameCast(crew.dancers, cast),
    tooMany = cast.length > maxDancers;
  function rename() {
    if (name.trim() === crew.name) return onMode("preview", key + "-rename");
    const found = crewNameProblem(name, crews, crew.id);
    setProblem(found);
    if (found) document.getElementById(key + "-name")?.focus();
    else onRename(name.trim());
  }
  const cancel = () => onMode("preview", `${key}-${mode}`);
  const actions = (
    <>
      <Button
        id={key + "-rename"}
        symbol="pencil"
        onClick={() => {
          setName(crew.name);
          setProblem(null);
          onMode("rename", key + "-name");
        }}
      >
        Rename
      </Button>
      <Button
        id={key + "-update"}
        symbol="users-round"
        disabled={same || tooMany}
        aria-describedby={same || tooMany ? key + "-note" : undefined}
        onClick={() => onMode("update", key + "-cancel")}
      >
        Update from current cast
      </Button>
      <Button
        id={key + "-delete"}
        className="danger"
        symbol="trash-2"
        onClick={() => onMode("delete", key + "-cancel")}
      >
        Delete
      </Button>
    </>
  );
  return (
    <li>
      <Button
        id={key}
        className="crewToggle"
        symbol={mode ? "chevron-down" : "chevron-right"}
        aria-expanded={!!mode}
        aria-controls={mode ? key + "-details" : undefined}
        onClick={() => onMode(mode ? null : "preview")}
      >
        <span>
          <b>{crew.name}</b>
          <em>
            {dancerCount(crew.dancers.length)} · Saved {day(crew.updated)}
          </em>
          {!mode && (
            <em className="crewPeek" aria-hidden>
              {crew.dancers.map((d) => d.name).join(", ")}
            </em>
          )}
        </span>
      </Button>
      {mode && (
        <div
          id={key + "-details"}
          className="crewDetails"
          onKeyDown={(e) => {
            // Step back first. The next Escape closes the dialog.
            if (e.key !== "Escape" || mode === "preview") return;
            if (e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.stopPropagation();
            cancel();
          }}
        >
          {mode === "rename" && (
            <div role="group" aria-label={`Rename ${crew.name}`}>
              <NameField
                id={key + "-name"}
                label="New crew name"
                value={name}
                problem={problem ?? failure}
                onChange={(value) => {
                  setName(value);
                  setProblem(null);
                }}
                onEnter={rename}
              />
              <div className="crewActions">
                <Button onClick={cancel}>Cancel</Button>
                <Button className="primary" onClick={rename}>
                  Save name
                </Button>
              </div>
            </div>
          )}
          {(mode === "update" || mode === "delete") && (
            <div
              role="group"
              className="crewConfirm"
              aria-labelledby={key + "-question"}
              aria-describedby={key + "-effect"}
            >
              <b id={key + "-question"}>
                {mode === "delete"
                  ? `Delete “${crew.name}”?`
                  : `Replace the dancers in “${crew.name}”?`}
              </b>
              <p id={key + "-effect"}>
                {mode === "delete"
                  ? "This removes the saved crew from this device and can’t be undone. "
                  : `The ${dancerCount(crew.dancers.length)} saved now will be replaced by the ${dancerCount(cast.length)} below. This can’t be undone. `}
                Your routines keep their dancers.
              </p>
              <Problem text={failure} />
              <div className="crewActions">
                <Button id={key + "-cancel"} onClick={cancel}>
                  Cancel
                </Button>
                {mode === "delete" ? (
                  <Button className="danger" symbol="trash-2" onClick={onDelete}>
                    Delete crew
                  </Button>
                ) : (
                  <Button className="primary" onClick={onUpdate}>
                    Replace dancers
                  </Button>
                )}
              </div>
            </div>
          )}
          {mode === "update" ? (
            <CastList dancers={cast} label="Current cast" />
          ) : (
            <CastList dancers={crew.dancers} label={`Dancers in ${crew.name}`} />
          )}
          {mode === "preview" && (
            <>
              {(same || tooMany) && (
                <p className="hint" id={key + "-note"}>
                  {same
                    ? "Matches the current cast."
                    : `A crew holds up to ${maxDancers} dancers. The current cast has ${cast.length}.`}
                </p>
              )}
              <div className="crewActions">{actions}</div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export function CrewManager() {
  const cast = useEditor((s) => s.data.dancers);
  const [crews, show] = useState<Crew[] | null>(null),
    [unread, setUnread] = useState(false),
    [name, setName] = useState(""),
    [opened, openCrew] = useState<{ id: number; mode: Mode } | null>(null),
    [failure, fail] = useState<Failure | null>(null),
    [notice, notify] = useState("");
  const busy = useRef(false),
    focusNext = useRef("");
  async function refresh() {
    try {
      show(await library.listCrews());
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
    openCrew(mode && { id, mode });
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
      fail({ at, text: failureText(error) });
    } finally {
      busy.current = false;
    }
  }
  function save() {
    const found = crewNameProblem(name, crews ?? []);
    if (found) {
      notify("");
      fail({ at: "new", text: found });
      return document.getElementById("crewName")?.focus();
    }
    if (cast.length > maxDancers) return;
    void run(
      "new",
      () => library.saveCrew(name.trim(), cast),
      () => {
        setName("");
        notify(`Saved “${name.trim()}” with ${dancerCount(cast.length)}.`);
      },
    );
  }
  const failedCrew = crews?.find((crew) => crew.id === failure?.at);
  return (
    <div className="crews" role="group" aria-labelledby="crewsHeading">
      <h3 id="crewsHeading" tabIndex={-1}>
        Saved crews
      </h3>
      <div className="crewSave">
        <NameField
          id="crewName"
          label="Save the current cast as"
          value={name}
          problem={failure?.at === "new" ? failure.text : null}
          onChange={(value) => {
            setName(value);
            if (failure?.at === "new") fail(null);
          }}
          onEnter={save}
        />
        <Button
          id="saveCrew"
          symbol="plus"
          disabled={cast.length > maxDancers}
          onClick={save}
        >
          Save crew
        </Button>
      </div>
      <p className="hint">
        {cast.length > maxDancers
          ? `A crew holds up to ${maxDancers} dancers. This cast has ${cast.length}.`
          : `Keeps ${cast.length === 1 ? "the name and color of 1 dancer" : `the names, colors and order of all ${cast.length} dancers`} on this device. Positions stay with the routine.`}
      </p>
      <p className="crewNotice" role="status">
        {notice}
      </p>
      {/* The crew this was about is gone, so its own place is too. */}
      {typeof failure?.at === "number" && !failedCrew && (
        <Problem text={failure.text} />
      )}
      {unread && (
        <div className="crewUnread">
          <Problem text="Could not read the saved crews on this device." />
          <Button symbol="rotate-ccw" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      )}
      {!crews ? (
        !unread && <p className="hint">Loading saved crews…</p>
      ) : crews.length ? (
        <ul className="crewList" aria-label="Saved crews">
          {crews.map((crew) => (
            <CrewEntry
              key={crew.id}
              crew={crew}
              crews={crews}
              cast={cast}
              mode={opened?.id === crew.id ? opened.mode : null}
              failure={failure?.at === crew.id ? failure.text : undefined}
              onMode={(mode, focus) => change(crew.id, mode, focus)}
              onRename={(next) =>
                void run(
                  crew.id,
                  () => renameCrew(crew, next),
                  () => {
                    change(crew.id, "preview", `crew-${crew.id}-rename`);
                    notify(`Renamed “${crew.name}” to “${next}”.`);
                  },
                )
              }
              onUpdate={() =>
                void run(
                  crew.id,
                  () => updateCrew(crew, cast),
                  () => {
                    change(crew.id, "preview", "crew-" + crew.id);
                    notify(
                      `Updated “${crew.name}” to ${dancerCount(cast.length)}.`,
                    );
                  },
                )
              }
              onDelete={() =>
                void run(
                  crew.id,
                  () => library.deleteCrew(crew.id),
                  () => {
                    change(crew.id, null, "crewsHeading");
                    notify(`Deleted “${crew.name}”.`);
                  },
                )
              }
            />
          ))}
        </ul>
      ) : (
        !unread && (
          <p className="crewEmpty">
            No crews saved yet. Name the current cast above to keep it for
            later.
          </p>
        )
      )}
    </div>
  );
}
