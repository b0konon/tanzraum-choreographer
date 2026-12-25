import { tr } from "./i18n";
import { useEffect, useRef } from "react";
import { BatchProgress, type BatchPhase } from "./BatchExport";
import { clock } from "./editor";
import type { Routine } from "./model";

/** The video ends with the last formation, even if the song goes on. */
export const videoLength = ({ forms }: Routine) =>
  forms.reduce((sum, form) => sum + form.duration, 0);

export function videoStatus(
  phase: BatchPhase,
  {
    supported,
    music,
    total,
  }: { supported: boolean; music: boolean; total: number },
  size = 0,
  error = "",
) {
  if (!supported)
    return tr("This browser can't record video. Update it or try another one.");
  if (phase === "running")
    return tr("Recording. Keep this tab visible and the dialog open.");
  if (phase === "cancelled") return tr("Cancelled. No video was created.");
  if (phase === "failed")
    return (
      tr("No video was created.") + " " + (error || tr("Something went wrong."))
    );
  const sound = music
    ? tr("Includes your music. Share only if you have permission.")
    : tr("Silent. Music is excluded.");
  if (phase === "done")
    return `${sound} · ${(size / 1024 / 1024).toFixed(1)} MB`;
  return tr(
    "Takes about {0} to record. Keep this tab visible until it's done. {1}",
    clock(Math.ceil(total)),
    sound,
  );
}

/** Offers to include the imported file. Projects and videos each have their own
    choice, so allowing one never allows the other. */
export function MusicChoice({
  id,
  name,
  about,
  track,
  checked,
  onChange,
}: {
  id: string;
  name: string;
  about: string;
  track: File | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLLabelElement>(null);
  // Below the last format, it would open behind the status.
  useEffect(() => {
    // Some browsers return a Promise here. React expects only a cleanup function.
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <label className="musicChoice" ref={ref}>
      <input
        type="checkbox"
        id={id}
        checked={checked && !!track}
        disabled={!track}
        aria-labelledby={id + "Name"}
        aria-describedby={id + "About"}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <b id={id + "Name"}>
          {track ? `${name} · ${track.name}` : tr("No music imported")}
        </b>
        <span id={id + "About"}>
          {track ? about : tr("The video will be silent.")}
        </span>
      </span>
    </label>
  );
}

export function VideoProgress({
  elapsed,
  total,
  onCancel,
}: {
  elapsed: number;
  total: number;
  onCancel: () => void;
}) {
  return (
    <BatchProgress
      label={tr("Video recorded")}
      format={clock}
      completed={elapsed}
      total={total}
      onCancel={onCancel}
    />
  );
}
