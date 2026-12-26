import { tr } from "./i18n";
import { useEffect, useState } from "react";
import type { Stage } from "./model";
import { Button, Mini } from "./shared";
import {
  draftMatches,
  draftOf,
  StageFields,
  stageLimits,
  stageSize,
  type StageDraft,
} from "./StageFields";
import { listStages, type SavedStage } from "./stages";

export type Stages = SavedStage[] | "loading" | "failed";

/** Stage fields for a new project, which a saved stage can fill in. */
export function StagePicker({ initial }: { initial: Stage }) {
  const [stages, load] = useState<Stages>("loading"),
    [attempt, retry] = useState(0),
    [manual, setManual] = useState(() => draftOf(initial)),
    [chosen, choose] = useState<SavedStage | null>(null);
  useEffect(() => {
    let current = true;
    listStages().then(
      (rows) => current && load(rows),
      () => current && load("failed"),
    );
    return () => {
      current = false;
    };
  }, [attempt]);
  return (
    <StagePickerFields
      stages={stages}
      chosen={chosen}
      draft={chosen ? draftOf(chosen.stage) : manual}
      choose={choose}
      // Typing over a saved stage carries on by hand from its settings.
      write={(draft) => {
        setManual(draft);
        choose(null);
      }}
      retried={attempt > 0}
      retry={() => {
        load("loading");
        retry(attempt + 1);
      }}
    />
  );
}
export function StagePickerFields({
  stages,
  chosen,
  draft,
  choose,
  write,
  retried = false,
  retry,
}: {
  stages: Stages;
  chosen: SavedStage | null;
  draft: StageDraft;
  choose: (stage: SavedStage | null) => void;
  write: (draft: StageDraft) => void;
  retried?: boolean;
  retry: () => void;
}) {
  const saved = Array.isArray(stages) ? stages : [];
  return (
    <div className="part" role="group" aria-label={tr("Stage")}>
      {saved.length > 0 && (
        <label className="field rows">
          {tr("Stage")}
          <select
            id="savedStage"
            // The retry button that had focus is gone by now.
            autoFocus={retried}
            value={chosen?.id ?? ""}
            onChange={(e) =>
              choose(
                saved.find(({ id }) => id === Number(e.target.value)) ?? null,
              )
            }
          >
            <option value="">{tr("Set by hand")}</option>
            <optgroup label={tr("Saved stages")}>
              {saved.map(({ id, name, stage }) => (
                <option key={id} value={id}>
                  {name} · {stageSize(stage)}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      )}
      <StageFields draft={draft} write={write} />
      {chosen && draftMatches(draft, chosen.stage) && (
        <div className="stageChosen hint">
          <Mini
            data={{ title: "", dancers: [], forms: [], stage: chosen.stage }}
            points={[]}
          />
          <p>
            <b>{stageSize(chosen.stage)}</b> {stageLimits(chosen.stage)}
            <br />
            {tr(
              "The project gets its own copy. Later changes to the saved stage or the project don't affect each other.",
            )}
          </p>
        </div>
      )}
      {!saved.length && (
        <div className="hint offer" role="status">
          {stages === "failed" ? (
            <>
              <span>
                {tr(
                  "Couldn't load your saved stages. You can still set the stage by hand.",
                )}
              </span>
              <Button
                id="retryStages"
                className="soft"
                symbol="rotate-cw"
                onClick={retry}
              >
                {tr("Try again")}
              </Button>
            </>
          ) : (
            <span>
              {stages === "loading"
                ? tr("Loading saved stages…")
                : tr(
                    "No saved stages yet. Tap the dimensions below the stage in a project to save its settings.",
                  )}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
