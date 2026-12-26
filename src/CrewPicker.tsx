import { tr } from "./i18n";
import { useEffect, useState } from "react";
import { library, type Crew } from "./storage";
import { CastList, dancerCount } from "./CrewManager";
import { Button } from "./shared";

export type Crews = Crew[] | "loading" | "failed";

/** Saved crews, or numbered dancers when none is chosen. */
export function CrewPicker({
  crew,
  choose,
}: {
  crew: Crew | null;
  choose: (crew: Crew | null) => void;
}) {
  const [crews, load] = useState<Crews>("loading");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let current = true;
    library.listCrews().then(
      (rows) => current && load(rows),
      () => current && load("failed"),
    );
    return () => {
      current = false;
    };
  }, [attempt]);
  return (
    <CrewFields
      crews={crews}
      crew={crew}
      choose={choose}
      retried={attempt > 0}
      retry={() => {
        load("loading");
        retry(attempt + 1);
      }}
    />
  );
}
export function CrewFields({
  crews,
  crew,
  choose,
  retried = false,
  retry,
}: {
  crews: Crews;
  crew: Crew | null;
  choose: (crew: Crew | null) => void;
  retried?: boolean;
  retry: () => void;
}) {
  const saved = Array.isArray(crews) ? crews : [];
  return (
    <>
      <div className="rows">
        {saved.length > 0 && (
          <label className="field">
            {tr("Start with")}
            <select
              id="crew"
              // The retry button that had focus is gone by now.
              autoFocus={retried}
              value={crew?.id ?? ""}
              onChange={(e) =>
                choose(
                  saved.find(({ id }) => id === Number(e.target.value)) ?? null,
                )
              }
            >
              <option value="">{tr("Numbered dancers")}</option>
              <optgroup label={tr("Saved crews")}>
                {saved.map(({ id, name, dancers }) => (
                  <option key={id} value={id}>
                    {name} · {dancerCount(dancers.length)}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        )}
        {/* Stays mounted to keep the typed count. Disabled fields don't validate. */}
        <label className="field" hidden={!!crew}>
          {tr("Dancers")}
          <input
            id="size"
            name="size"
            type="number"
            required
            min="1"
            max="60"
            defaultValue="8"
            disabled={!!crew}
          />
        </label>
      </div>
      {crew && (
        <div className="part">
          <div className="rows">
            <CastList
              dancers={crew.dancers}
              label={`${crew.name}, ${dancerCount(crew.dancers.length)}`}
            />
          </div>
          <p className="hint">
            {tr(
              "The project gets its own copy. Later changes to the crew or the project don't affect each other.",
            )}
          </p>
        </div>
      )}
      {!saved.length && (
        <div className="hint offer" role="status">
          {crews === "failed" ? (
            <>
              <span>
                {tr(
                  "Couldn't load your saved crews. You can still start with numbered dancers.",
                )}
              </span>
              <Button
                id="retryCrews"
                className="soft"
                symbol="rotate-cw"
                onClick={retry}
              >
                {tr("Try again")}
              </Button>
            </>
          ) : (
            <span>
              {crews === "loading"
                ? tr("Loading saved crews…")
                : tr(
                    "No saved crews yet. Open Dancers in a project to save its dancers as a crew.",
                  )}
            </span>
          )}
        </div>
      )}
    </>
  );
}
