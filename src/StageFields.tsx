import { number, tr } from "./i18n";
import type { Stage } from "./model";
import { sameStage, stageFields } from "./stages";

/** What the fields hold while typing, which may not be a number yet. */
export type StageDraft = Record<keyof Stage, string>;
export const draftOf = (stage: Stage): StageDraft => ({
  width: String(stage.width),
  depth: String(stage.depth),
  speed: String(stage.speed),
  spacing: String(stage.spacing),
});
export const stageOf = (draft: StageDraft): Stage => ({
  width: Number(draft.width),
  depth: Number(draft.depth),
  speed: Number(draft.speed),
  spacing: Number(draft.spacing),
});
export const draftMatches = (draft: StageDraft, stage: Stage) =>
  sameStage(stageOf(draft), stage);
export const stageSize = ({ width, depth }: Stage) =>
  `${number(width)} × ${number(depth)} m`;
export const stageLimits = ({ speed, spacing }: Stage) =>
  tr("{0} m/s · {1} m gap", speed, spacing);

export function StageFields({
  draft,
  write,
}: {
  draft: StageDraft;
  write: (draft: StageDraft) => void;
}) {
  return (
    <div className="rows">
      {stageFields().map(([key, title]) => (
        <label key={key} className="field">
          {title}
          <input
            type="number"
            step=".01"
            min=".1"
            max="1000"
            required
            name={key}
            id={key + "Meters"}
            value={draft[key]}
            onChange={(e) => write({ ...draft, [key]: e.target.value })}
          />
        </label>
      ))}
    </div>
  );
}
