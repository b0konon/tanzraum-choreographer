import { decimal, tr } from "./i18n";
import { Icon } from "./shared";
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
    return `${sound} · ${decimal(size / 1024 / 1024, 1)} MB`;
  return tr(
    "Takes about {0} to record. Keep this tab visible until it's done. {1}",
    clock(Math.ceil(total)),
    sound,
  );
}

/** Says what happens when the song and the routine end at different times. */
export function LengthNote({ song, total }: { song: number; total: number }) {
  if (!song || Math.abs(song - total) < 0.5) return null;
  const lengths = [song, total].map((time) => clock(Math.round(time)));
  return (
    <p className="lengthNote" role="status">
      <Icon name="triangle-alert" />
      <span>
        {song > total
          ? tr(
              "Song {0}, routine {1}: the video ends with the last formation and leaves out the rest of the song.",
              ...lengths,
            )
          : tr(
              "Song {0}, routine {1}: the last {2} of the video are silent.",
              ...lengths,
              clock(Math.round(total - song)),
            )}
      </span>
    </p>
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
    <label className="field musicChoice" ref={ref}>
      <span className="name">
        <b id={id + "Name"}>
          {track ? `${name} · ${track.name}` : tr("No music imported")}
        </b>
        <em id={id + "About"}>
          {track ? about : tr("The video will be silent.")}
        </em>
      </span>
      <input
        type="checkbox"
        id={id}
        className="switch"
        checked={checked && !!track}
        disabled={!track}
        aria-labelledby={id + "Name"}
        aria-describedby={id + "About"}
        onChange={(e) => onChange(e.target.checked)}
      />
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
