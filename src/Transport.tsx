import { tr } from "./i18n";
import { useEffect, useState } from "react";
import { decode, identify, toWav, withType } from "./audioFile";
import {
  get,
  set,
  useEditor,
  select,
  end,
  clock,
  fineClock,
  open,
} from "./editor";
import { CountControls } from "./CountControls";
import { CueControls } from "./CueControls";
import { LoopControls } from "./LoopControls";
import { MarkerControls } from "./MarkerControls";
import { ImportStatus } from "./ImportStatus";
import { importMusic } from "./musicImport";
import { runPlayback, togglePlay } from "./rehearsal";
import { Button } from "./shared";
import { buildPeaks } from "./timeline";
import {
  BoundaryModes,
  TimelineView,
  useViewport,
  ZoomControls,
} from "./TimelineView";
const audio = new Audio();
export { togglePlay };
/**
 * Safari only lets a tap start sound. Call this in the tap that begins a
 * countdown, so the track may start by itself when it ends.
 */
export function unlockAudio() {
  if (!audio.src || !audio.paused) return;
  audio.play().catch(() => {});
  audio.pause();
}
/** Drives the only audio element. App keeps it running in every view. */
export function usePlayback() {
  const playing = useEditor((s) => s.playing),
    speed = useEditor((s) => s.speed),
    track = useEditor((s) => s.track);
  // Playback picks up again after each new source.
  const [loads, loaded] = useState(0);
  useEffect(() => {
    set({ duration: 0, peaks: [] });
    if (!track) return;
    const file = track;
    let live = true,
      converted = false,
      url = "";
    function load(source: Blob) {
      URL.revokeObjectURL(url);
      audio.src = url = URL.createObjectURL(source);
      loaded((n) => n + 1);
    }
    /** Plays the decoded sound where the original can't be played well. */
    async function convert() {
      converted = true;
      const wav = toWav(await decode(file, 2, 44100));
      if (live) load(wav);
    }
    audio.ondurationchange = () => {
      if (Number.isFinite(audio.duration)) set({ duration: audio.duration });
    };
    const fail = () => {
      if (!live) return;
      set({ playing: false });
      alert(tr("Cannot play this track on this device. Try another format."));
    };
    audio.onerror = () => {
      if (converted) return fail();
      audio.removeAttribute("src");
      convert().catch(fail);
    };
    async function prepare() {
      const kind = await identify(file).catch(() => null);
      if (!live) return;
      load(withType(file, kind));
      const buffer = await decode(file);
      if (!live) return;
      const peaks = buildPeaks(buffer.getChannelData(0), buffer.sampleRate);
      set({ peaks, duration: get().duration || buffer.duration });
      // Without an index, browsers only guess the length and miss the right
      // spot when seeking. Damaged files can claim a length they don't have.
      if (
        (kind === "mp3" || kind === "aac") &&
        !converted &&
        Math.abs(audio.duration - buffer.duration) > 0.5
      )
        await convert();
    }
    prepare().catch(() => {
      /* Media playback may work even when waveform decoding fails. */
    });
    return () => {
      live = false;
      audio.onerror = audio.ondurationchange = null;
      audio.pause();
      URL.revokeObjectURL(url);
      audio.removeAttribute("src");
      audio.load();
    };
  }, [track]);
  useEffect(() => {
    audio.playbackRate = speed;
  }, [speed]);
  useEffect(() => {
    if (!playing) return;
    return runPlayback(audio);
  }, [playing, track, loads]);
}
function CurrentTime() {
  const display = useEditor((s) => fineClock(s.time));
  return <b id="now">{display}</b>;
}
export function Transport() {
  const index = useEditor((s) => s.index);
  const track = useEditor((s) => s.track);
  const playing = useEditor((s) => s.playing);
  const speed = useEditor((s) => s.speed);
  // Edits, undo and loaded tracks can all change the length.
  const total = useEditor(end),
    timeline = useViewport(total);
  return (
    <footer>
      <div className="transport">
        <Button
          id="music"
          aria-label={track ? tr("Music: {0}", track.name) : tr("Import music")}
          symbol="music-2"
          onClick={() => {
            set({ playing: false });
            if (track) open("music");
            else document.getElementById("audioFile")?.click();
          }}
        >
          <span>{track?.name || tr("Import music")}</span>
        </Button>
        <input
          id="audioFile"
          type="file"
          // No accept filter. On iPads "audio/*" means movies, which leaves
          // MP3 files greyed out. The import checks the content instead.
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importMusic(file);
          }}
        />
        <ImportStatus />
        <div className="songTools">
          <MarkerControls />
          <CueControls />
          <CountControls />
        </div>
        <div className="controls">
          <LoopControls />
          <Button
            id="prev"
            title={tr("Previous formation")}
            symbol="skip-back"
            onClick={() => select(index - 1)}
          />
          <Button
            id="play"
            title={playing ? tr("Pause") : tr("Play")}
            symbol={playing ? "pause" : "play"}
            onClick={togglePlay}
          />
          <Button
            id="next"
            title={tr("Next formation")}
            symbol="skip-forward"
            onClick={() => select(index + 1)}
          />
          <Button
            id="speed"
            title={tr("Playback speed")}
            onClick={() => {
              const speeds = [1, 1.25, 1.5, 0.5, 0.75];
              set({
                speed: speeds[(speeds.indexOf(speed) + 1) % speeds.length],
              });
            }}
          >
            {speed}×
          </Button>
        </div>
        <div className="time">
          <CurrentTime /> / <span id="total">{clock(timeline.total)}</span>
        </div>
        <BoundaryModes {...timeline} />
        <ZoomControls {...timeline} />
      </div>
      <TimelineView timeline={timeline} />
    </footer>
  );
}
