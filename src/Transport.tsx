import { useEffect } from "react";
import {
  get,
  set,
  useEditor,
  select,
  seek,
  end,
  start,
  clock,
  fineClock,
  open,
  changeTrack,
} from "./editor";
import { Button } from "./shared";
import { buildPeaks } from "./timeline";
import {
  BoundaryModes,
  TimelineView,
  useViewport,
  ZoomControls,
} from "./TimelineView";
const audio = new Audio();
function mediaSource(track: File) {
  return /\.webm$/i.test(track.name) &&
    !/^(audio|video)\/webm/i.test(track.type)
    ? track.slice(0, track.size, "audio/webm")
    : track;
}
export function togglePlay() {
  const { playing, time, loop, index } = get();
  if (playing) {
    set({ playing: false });
    return;
  }
  if (time >= end() || (loop && time >= start(index + 1)))
    seek(loop ? start(index) : 0);
  set({ playing: true });
}
function usePlayback() {
  const playing = useEditor((s) => s.playing),
    speed = useEditor((s) => s.speed),
    track = useEditor((s) => s.track);
  useEffect(() => {
    set({ duration: 0, peaks: [] });
    if (!track) return;
    let live = true;
    const source = mediaSource(track);
    audio.ondurationchange = () => {
      if (Number.isFinite(audio.duration)) set({ duration: audio.duration });
    };
    audio.onerror = () => {
      set({ playing: false });
      alert("Cannot play this track on this device. Try another format.");
    };
    audio.src = URL.createObjectURL(source);
    async function decode() {
      const buffer = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
        await source.arrayBuffer(),
      );
      if (!live) return;
      const peaks = buildPeaks(buffer.getChannelData(0), buffer.sampleRate);
      set({ peaks, duration: get().duration || buffer.duration });
    }
    decode().catch(() => {
      /* Media playback may work even when waveform decoding fails. */
    });
    return () => {
      live = false;
      audio.onerror = audio.ondurationchange = null;
      audio.pause();
      URL.revokeObjectURL(audio.src);
      audio.removeAttribute("src");
      audio.load();
    };
  }, [track]);
  useEffect(() => {
    audio.playbackRate = speed;
  }, [speed]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(),
      frame: number;
    function sync() {
      if (audio.src && get().time < audio.duration) {
        audio.currentTime = get().time;
        audio.playbackRate = get().speed;
        audio.play().catch((error) => {
          if (error.name !== "AbortError") {
            set({ playing: false });
            alert("Unable to play this track.");
          }
        });
      }
    }
    function tick(now: number) {
      const { time, speed, index, loop } = get();
      const t =
        audio.src && !audio.ended && !audio.paused
          ? audio.currentTime
          : time + ((now - last) * speed) / 1000;
      last = now;
      if (loop && t >= start(index + 1)) {
        seek(start(index));
        sync();
      } else seek(t);
      if (get().time >= end()) set({ playing: false });
      else frame = requestAnimationFrame(tick);
    }
    sync();
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      audio.pause();
    };
  }, [playing, track]);
}
function CurrentTime() {
  const display = useEditor((s) => fineClock(s.time));
  return <b id="now">{display}</b>;
}
export function Transport() {
  usePlayback();
  const index = useEditor((s) => s.index);
  const track = useEditor((s) => s.track);
  const playing = useEditor((s) => s.playing);
  const speed = useEditor((s) => s.speed);
  const loop = useEditor((s) => s.loop);
  // Edits, undo and loaded tracks can all change the length.
  const total = useEditor(end),
    timeline = useViewport(total);
  return (
    <footer>
      <div className="transport">
        <Button
          id="music"
          symbol="music-2"
          onClick={() => {
            set({ playing: false });
            if (track) open("music");
            else document.getElementById("audioFile")?.click();
          }}
        >
          <span>{track?.name || "Import music"}</span>
        </Button>
        <input
          id="audioFile"
          type="file"
          accept="audio/*,audio/webm,video/webm,.webm"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            const probe = new Audio(),
              url = URL.createObjectURL(mediaSource(file));
            const previous = get().data;
            probe.onloadedmetadata = () => {
              URL.revokeObjectURL(url);
              if (previous === get().data) changeTrack(file);
            };
            probe.onerror = () => {
              URL.revokeObjectURL(url);
              alert(
                "Cannot play this track on this device. Try another format.",
              );
            };
            probe.preload = "metadata";
            probe.src = url;
          }}
        />
        <div className="controls">
          <Button
            id="loop"
            title="Loop current formation"
            symbol="repeat-2"
            className={loop ? "active" : ""}
            onClick={() => set({ loop: !loop })}
          />
          <Button
            id="prev"
            title="Previous formation"
            symbol="skip-back"
            onClick={() => select(index - 1)}
          />
          <Button
            id="play"
            title={playing ? "Pause" : "Play"}
            symbol={playing ? "pause" : "play"}
            onClick={togglePlay}
          />
          <Button
            id="next"
            title="Next formation"
            symbol="skip-forward"
            onClick={() => select(index + 1)}
          />
          <Button
            id="speed"
            title="Playback speed"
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
