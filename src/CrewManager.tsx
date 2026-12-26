import { language, tr, quantity } from "./i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEditor } from "./editor";
import type { Routine } from "./model";
import { Avatar, Button, Icon } from "./shared";
import { library, type Crew } from "./storage";

type Cast = Routine["dancers"];
type Mode = "preview" | "rename" | "update" | "delete";
type Failure = { at: "list" | "new" | number; text: string };
const maxDancers = 60;

export const dancerCount = (n: number) => quantity(n, "dancer");
// Matches how storage compares names.
const nameKey = (name: string) => name.trim().normalize().toLowerCase();
export function crewNameProblem(name: string, crews: Crew[], own?: number) {
  const length = name.trim().length;
  if (!length) return tr("Enter a name for the crew.");
  if (length > 80)
    return tr("Use up to 80 characters. This name has {0}.", length);
  const taken = crews.find(
    (crew) => crew.id !== own && nameKey(crew.name) === nameKey(name),
  );
  if (!taken) return null;
  return (
    tr("A crew called “{0}” already exists. Choose another name", taken.name) +
    (own === undefined ? tr(", or open that crew to update it.") : ".")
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
    : tr(
        "Could not change the saved crews. Check that this browser allows storage and has free space, then try again.",
      );
}
function day(updated: number) {
  const date = new Date(updated);
  return date.toLocaleDateString(language, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
}

function Problem({ id, text }: { id?: string; text?: string | null }) {
  return text ? (
    <p className="problem" id={id} role="alert">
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
    <div className="field text">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        autoComplete="off"
        enterKeyHint="done"
        placeholder={tr("Name")}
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
export function CastList({
  dancers,
  label,
  numbered,
}: {
  dancers: Cast;
  label: string;
  numbered?: boolean;
}) {
  return (
    <ol className="names" aria-label={label}>
      {dancers.map((dancer, i) => (
        <li key={i}>
          <Avatar {...dancer} />
          <span>
            {numbered && `${i + 1}. `}
            {dancer.name}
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
        {tr("Rename")}
      </Button>
      <Button
        id={key + "-update"}
        symbol="users-round"
        disabled={same || tooMany}
        aria-describedby={same || tooMany ? key + "-note" : undefined}
        onClick={() => onMode("update", key + "-cancel")}
      >
        {tr("Update from current cast")}
      </Button>
      <Button
        id={key + "-delete"}
        className="danger"
        symbol="trash-2"
        onClick={() => onMode("delete", key + "-cancel")}
      >
        {tr("Delete")}
      </Button>
    </>
  );
  return (
    <li className="entry">
      <Button
        id={key}
        aria-expanded={!!mode}
        aria-controls={mode ? key + "-details" : undefined}
        onClick={() => onMode(mode ? null : "preview")}
      >
        <span>
          <b>{crew.name}</b>
          <em>
            {dancerCount(crew.dancers.length)}
            {" " + tr("· Saved") + " "}
            {day(crew.updated)}
          </em>
          {!mode && (
            <em className="peek" aria-hidden>
              {crew.dancers.map((d) => d.name).join(", ")}
            </em>
          )}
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
          {mode === "rename" && (
            <div role="group" aria-label={tr("Rename {0}", crew.name)}>
              <NameField
                id={key + "-name"}
                label={tr("New crew name")}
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
                  ? tr("Delete “{0}”?", crew.name)
                  : tr("Replace the dancers in “{0}”?", crew.name)}
              </b>
              <p id={key + "-effect"}>
                {mode === "delete"
                  ? tr(
                      "This removes the saved crew from this device and can’t be undone.",
                    ) + " "
                  : tr(
                      "The {0} saved now will be replaced by the {1} below. This can’t be undone.",
                      dancerCount(crew.dancers.length),
                      dancerCount(cast.length),
                    ) + " "}
                {tr("Your routines keep their dancers.")}
              </p>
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
                    {tr("Delete crew")}
                  </Button>
                ) : (
                  <Button className="primary" onClick={onUpdate}>
                    {tr("Replace dancers")}
                  </Button>
                )}
              </div>
            </div>
          )}
          {mode === "update" ? (
            <CastList numbered dancers={cast} label={tr("Current cast")} />
          ) : (
            <CastList
              numbered
              dancers={crew.dancers}
              label={tr("Dancers in {0}", crew.name)}
            />
          )}
          {mode === "preview" && (
            <>
              {(same || tooMany) && (
                <p className="hint" id={key + "-note"}>
                  {same
                    ? tr("Matches the current cast.")
                    : tr(
                        "A crew holds up to {0} dancers. The current cast has {1}.",
                        maxDancers,
                        cast.length,
                      )}
                </p>
              )}
              <div className="actions">{actions}</div>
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
        notify(
          tr("Saved “{0}” with {1}.", name.trim(), dancerCount(cast.length)),
        );
      },
    );
  }
  const failedCrew = crews?.find((crew) => crew.id === failure?.at);
  return (
    <div className="part" role="group" aria-labelledby="crewsHeading">
      <h3 id="crewsHeading" tabIndex={-1}>
        {tr("Saved crews")}
      </h3>
      <div className="rows saveAs">
        <NameField
          id="crewName"
          label={tr("Save the current cast as")}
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
          className="soft"
          disabled={cast.length > maxDancers}
          onClick={save}
        >
          {tr("Save crew")}
        </Button>
      </div>
      <p className="hint">
        {cast.length > maxDancers
          ? tr(
              "A crew holds up to {0} dancers. This cast has {1}.",
              maxDancers,
              cast.length,
            )
          : tr(
              "Keeps {0} on this device. Positions stay with the routine.",
              cast.length === 1
                ? tr("the name and color of 1 dancer")
                : tr(
                    "the names, colors and order of all {0} dancers",
                    cast.length,
                  ),
            )}
      </p>
      <p className="notice" role="status">
        {notice}
      </p>
      {/* The crew this was about is gone, so its own place is too. */}
      {typeof failure?.at === "number" && !failedCrew && (
        <Problem text={failure.text} />
      )}
      {unread && (
        <div className="offer">
          <Problem
            text={tr("Could not read the saved crews on this device.")}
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
      {!crews ? (
        !unread && <p className="hint">{tr("Loading saved crews…")}</p>
      ) : crews.length ? (
        <ul className="rows" aria-label={tr("Saved crews")}>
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
                    notify(tr("Renamed “{0}” to “{1}”.", crew.name, next));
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
                      tr(
                        "Updated “{0}” to {1}.",
                        crew.name,
                        dancerCount(cast.length),
                      ),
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
                    notify(tr("Deleted “{0}”.", crew.name));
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
              "No crews saved yet. Name the current cast above to keep it for later.",
            )}
          </p>
        )
      )}
    </div>
  );
}
