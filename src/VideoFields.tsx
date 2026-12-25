import { BatchProgress, type BatchPhase } from "./BatchExport";
import { clock } from "./editor";
import type { Routine } from "./model";

/** The video ends with the last formation, even if the song goes on. */
export const videoLength = ({ forms }: Routine) =>
  forms.reduce((sum, form) => sum + form.duration, 0);

export function videoStatus(
  phase: BatchPhase,
  { supported, music, total }: { supported: boolean; music: boolean; total: number },
  size = 0,
  error = "",
) {
  if (!supported)
    return "This browser can't record video. Update it or try another one.";
  if (phase === "running")
    return "Recording. Keep this tab visible and the dialog open.";
  if (phase === "cancelled") return "Cancelled. No video was created.";
  if (phase === "failed")
    return "No video was created. " + (error || "Something went wrong.");
  const sound = music
    ? "Includes your music. Share only if you have permission."
    : "Silent. Music is excluded.";
  if (phase === "done")
    return `${sound} · ${(size / 1024 / 1024).toFixed(1)} MB`;
  return `Takes about ${clock(Math.ceil(total))} to record. Keep this tab visible until it's done. ${sound}`;
}

/** Music is a choice of its own, apart from the one for project files. */
export function VideoMusic({
  track,
  checked,
  onChange,
}: {
  track: File | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="include">
      <input
        type="checkbox"
        id="videoMusic"
        checked={checked && !!track}
        disabled={!track}
        onChange={(e) => onChange(e.target.checked)}
      />
      {track ? `Include music · ${track.name}` : "No music imported"}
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
      label="Video recorded"
      format={clock}
      completed={elapsed}
      total={total}
      onCancel={onCancel}
    />
  );
}
