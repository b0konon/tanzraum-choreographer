import { tr } from "./i18n";
import { open, saveAsCopy, useEditor } from "./editor";
import { keepGuide } from "./guide";
import "./save-recovery.css";

export function SaveRecovery() {
  const error = useEditor((state) => state.saveError),
    busy = useEditor((state) => state.busy),
    music = useEditor((state) => !!state.track);
  if (!error) return null;
  return (
    <div
      className="saveRecovery"
      onKeyDown={(event) => {
        if (event.code === "Space") event.stopPropagation();
      }}
    >
      <div role="alert">
        <strong>{tr("Unsaved changes")}</strong> {error}
        {music &&
          " " + tr("For audio, select “Include original file” in Export.")}
      </div>
      <div className="saveRecoveryActions">
        <button disabled={busy} onClick={() => void keepGuide(saveAsCopy)}>
          {tr("Save as copy")}
        </button>
        <button disabled={busy} onClick={() => open("export")}>
          Export
        </button>
      </div>
    </div>
  );
}
