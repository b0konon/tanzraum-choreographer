import {
  useEffect,
  useRef,
  type PointerEvent,
  type CSSProperties,
} from "react";
import {
  get,
  set,
  useEditor,
  select,
  seek,
  end,
  start,
  clock,
  open,
  changeTrack,
} from "./editor";
import { Button } from "./shared";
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
      const samples = buffer.getChannelData(0);
      const peaks = Array.from({ length: 600 }, (_, i) => {
        let peak = 0;
        for (
          let j = Math.floor((i * samples.length) / 600);
          j < ((i + 1) * samples.length) / 600;
          j += 4
        )
          peak = Math.max(peak, Math.abs(samples[j]));
        return peak;
      });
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
const palette = [
  ["#e3dbff", "#5530b3"],
  ["#c9efeb", "#166c68"],
  ["#ffe1c1", "#945015"],
  ["#fcd7e7", "#a53d71"],
  ["#dae6ff", "#365ca8"],
  ["#ded9fa", "#61469f"],
];
function Playhead({ total }: { total: number }) {
  const time = useEditor((s) => s.time);
  return <div id="needle" style={{ left: (100 * time) / total + "%" }} />;
}
function CurrentTime() {
  const display = useEditor((s) => clock(s.time));
  return <b id="now">{display}</b>;
}
export function Transport() {
  usePlayback();
  const data = useEditor((s) => s.data);
  const index = useEditor((s) => s.index);
  const track = useEditor((s) => s.track);
  const peaks = useEditor((s) => s.peaks);
  const playing = useEditor((s) => s.playing);
  const speed = useEditor((s) => s.speed);
  const loop = useEditor((s) => s.loop);
  const duration = useEditor((s) => s.duration);
  const total = end(),
    wave = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = wave.current?.getContext("2d");
    if (!ctx || !peaks.length) return;
    ctx.clearRect(0, 0, 1600, 72);
    ctx.fillStyle = "#9380ea";
    const w = (1600 * duration) / total / peaks.length;
    peaks.forEach((v, i) =>
      ctx.fillRect(i * w, 36 - v * 35, w * 0.75, 2 + v * 70),
    );
  }, [peaks, total, duration]);
  const step =
    [1, 2, 4, 5, 8, 10, 15, 20, 30, 60, 120, 300, 600].find(
      (s) => total / s <= 12,
    ) || Math.ceil(total / 10);
  function scrub(e: PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * total);
  }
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
          <CurrentTime /> / <span id="total">{clock(total)}</span>
        </div>
      </div>
      <div
        id="timeline"
        onPointerDown={(e) => {
          set({ playing: false });
          e.currentTarget.setPointerCapture(e.pointerId);
          scrub(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e);
        }}
      >
        <div id="ticks">
          {Array.from({ length: Math.ceil(total / step) }, (_, i) => (
            <span key={i} style={{ left: (100 * i * step) / total + "%" }}>
              {clock(i * step)}
            </span>
          ))}
        </div>
        <canvas
          id="wave"
          ref={wave}
          width={1600}
          height={72}
          hidden={!peaks.length}
        />
        <div id="blocks">
          {data.forms.map((f, i) => (
            <div
              key={i}
              className={index === i ? "current" : ""}
              style={
                {
                  width: (100 * f.duration) / total + "%",
                  "--block-bg": palette[i % 6][0],
                  "--block-text": palette[i % 6][1],
                } as CSSProperties
              }
            >
              {String(i + 1).padStart(2, "0")} &nbsp; {f.name}
            </div>
          ))}
        </div>
        <Playhead total={total} />
      </div>
    </footer>
  );
}
