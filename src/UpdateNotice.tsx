import { useEffect, useState } from "react";
import { useEditor } from "./editor";
import { tr } from "./i18n";
import { Button } from "./shared";
import {
  applyUpdate,
  calm,
  dismissUpdate,
  useUpdates,
  type UpdateProblem,
} from "./updates";
import "./update-notice.css";

export function updateMessage(
  outdated: boolean,
  updating: boolean,
  problem: UpdateProblem | null,
) {
  if (updating) return tr("Saving and updating…");
  if (problem === "exporting")
    return tr("Not updated. Wait for the export to finish.");
  if (problem === "busy") return tr("Not updated. Try again in a moment.");
  if (problem === "unsaved")
    return tr(
      "Not updated, because your changes couldn’t be saved. Save a copy or export them first.",
    );
  if (problem === "failed")
    return tr(
      "Couldn’t update. Close every Tanzraum window, then open it again.",
    );
  return outdated
    ? tr("Tanzraum was updated in another tab. Update here too.")
    : tr("A new version is ready");
}

export function UpdateButton({ id }: { id: string }) {
  const updating = useUpdates((s) => s.updating);
  return (
    <Button
      id={id}
      className="primary updateButton"
      disabled={updating}
      onClick={() => void applyUpdate()}
    >
      {tr("Update")}
    </Button>
  );
}

/** The status region stays in the page so that its text is read out. */
export function UpdateBar({ shown }: { shown: boolean }) {
  const { outdated, updating, problem } = useUpdates();
  return (
    <div
      className={"updateNotice" + (shown ? " shown" : "")}
      onKeyDown={(event) => {
        if (event.code === "Space") event.stopPropagation();
      }}
    >
      <span role="status">
        {shown && updateMessage(outdated, updating, problem)}
      </span>
      {shown && (
        <>
          <UpdateButton id="update" />
          <Button
            id="dismissUpdate"
            title={tr("Not now")}
            aria-label={tr("Not now")}
            symbol="x"
            disabled={updating}
            onClick={dismissUpdate}
          />
        </>
      )}
    </div>
  );
}

export function UpdateNotice() {
  const offered = useUpdates((s) => (s.waiting || s.outdated) && !s.dismissed),
    [settled, settle] = useState(false);
  // It takes up space, so it waits for a drag or playback to end before it
  // moves the stage. Once shown it stays.
  useEffect(() => {
    if (!offered) return settle(false);
    if (calm()) return settle(true);
    let wait: ReturnType<typeof setTimeout>;
    const later = () => {
      clearTimeout(wait);
      // The click after a release still belongs to the old layout.
      wait = setTimeout(() => calm() && settle(true), 300);
    };
    const stop = useEditor.subscribe(later);
    addEventListener("pointerup", later);
    addEventListener("pointercancel", later);
    return () => {
      clearTimeout(wait);
      stop();
      removeEventListener("pointerup", later);
      removeEventListener("pointercancel", later);
    };
  }, [offered]);
  return <UpdateBar shown={offered && settled} />;
}
