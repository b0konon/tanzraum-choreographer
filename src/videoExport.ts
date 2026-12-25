import { tr } from "./i18n";
import type { ExportOptions } from "./exportFiles";
import type { Routine } from "./model";
import { withWebmDuration } from "./webmDuration";

type VideoOptions = Extract<ExportOptions, { format: "video" }>;

function recordingType(audio: boolean) {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function" ||
    typeof HTMLCanvasElement === "undefined" ||
    typeof HTMLCanvasElement.prototype.captureStream !== "function"
  )
    return;
  return [
    audio
      ? "video/mp4;codecs=avc1.42E01F,mp4a.40.2"
      : "video/mp4;codecs=avc1.42E01F",
    audio ? "video/webm;codecs=vp8,opus" : "video/webm;codecs=vp8",
    "video/mp4",
    "video/webm",
  ].find((type) => MediaRecorder.isTypeSupported(type));
}

export function videoSupported(): boolean {
  return !!recordingType(false);
}

async function decodeTrack(context: AudioContext, track: File) {
  try {
    await context.resume();
    const bytes = await track.arrayBuffer();
    if (context.state !== "closed") return await context.decodeAudioData(bytes);
  } catch (cause) {
    throw Error(tr("Could not read the audio track. Try a silent video."), {
      cause,
    });
  }
}

export async function recordVideo(
  data: Routine,
  { track, signal, onProgress }: VideoOptions,
): Promise<Blob> {
  signal?.throwIfAborted();
  const mimeType = recordingType(!!track);
  if (!mimeType) throw Error(tr("This browser cannot record this video."));
  const total = data.forms.reduce((sum, form) => sum + form.duration, 0);
  if (!(total > 0 && Number.isFinite(total)))
    throw Error(tr("Choose a routine with a positive duration."));
  const hidden = () =>
    Error(tr("Keep this tab visible throughout video export."));
  if (document.hidden) throw hidden();

  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw Error(tr("Could not create the video canvas."));

  let audio: AudioContext | undefined;
  let source: AudioBufferSourceNode | undefined;
  let destination: MediaStreamAudioDestinationNode | undefined;
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let frame = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let fail!: (reason: unknown) => void;
  const interrupted = new Promise<never>((_, reject) => {
    fail = reject;
  });
  const cancel = () => fail(signal?.reason);
  const visibility = () => {
    if (document.hidden) fail(hidden());
  };
  signal?.addEventListener("abort", cancel);
  document.addEventListener("visibilitychange", visibility);
  try {
    // Resume synchronously in the export click, before loading the renderer.
    if (track) {
      if (typeof AudioContext === "undefined")
        throw Error(
          tr("This browser cannot export audio. Try a silent video."),
        );
      audio = new AudioContext();
    }
    timeout = setTimeout(
      () => fail(Error(tr("Video preparation timed out."))),
      60000,
    );
    const [buffer, draw] = await Promise.race([
      interrupted,
      Promise.all([
        audio && track ? decodeTrack(audio, track) : undefined,
        import("./videoFrame").then(({ prepareVideoFrame }) =>
          prepareVideoFrame(data),
        ),
      ]),
    ]);
    clearTimeout(timeout);
    // Pace draws at 30 fps below. A second rate limit on captureStream
    // drops frames when the display and capture clocks drift apart.
    stream = canvas.captureStream();
    const [video] = stream.getVideoTracks();
    if (!video) throw Error(tr("Could not capture video."));
    if (audio) {
      if (!buffer || audio.state !== "running")
        throw Error(tr("Could not start audio."));
      source = audio.createBufferSource();
      source.buffer = buffer;
      // The destination stays live and produces silence after a short song ends.
      destination = audio.createMediaStreamDestination();
      source.connect(destination);
      stream.addTrack(destination.stream.getAudioTracks()[0]);
      audio.onstatechange = () => {
        if (audio?.state !== "running")
          fail(Error(tr("Audio playback was interrupted.")));
      };
    }

    const recording = new MediaRecorder(stream, { mimeType });
    recorder = recording;
    const chunks: Blob[] = [];
    let finished = false;
    const stopped = new Promise<void>((resolve) => {
      recording.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      recording.onerror = () => fail(Error(tr("Video recording failed.")));
      recording.onstop = () => {
        if (finished) resolve();
        else fail(Error(tr("Video recording stopped early.")));
      };
    });
    const now = () => audio?.currentTime ?? performance.now() / 1000;
    draw(ctx, 0);
    recording.start(1000);
    const start = now();
    source?.start(start, 0, total);
    onProgress?.(0, total);
    let lastFrame = 0;
    // Redraw even during holds so the canvas keeps sending frames.
    const tick = () => {
      try {
        const elapsed = Math.min(total, now() - start);
        const index = Math.floor(elapsed * 30);
        if (index > lastFrame || elapsed === total) {
          lastFrame = index;
          draw(ctx, elapsed);
          onProgress?.(elapsed, total);
        }
        if (elapsed < total) {
          frame = requestAnimationFrame(tick);
        } else {
          finished = true;
          recording.stop();
        }
      } catch (error) {
        fail(error);
      }
    };
    frame = requestAnimationFrame(tick);
    timeout = setTimeout(
      () => fail(Error(tr("Video recording timed out."))),
      total * 1000 + 15000,
    );
    await Promise.race([interrupted, stopped]);
    if (!chunks.length) throw Error(tr("The browser recorded an empty video."));
    const blob = new Blob(chunks, { type: mimeType.split(";")[0] });
    return blob.type === "video/webm" ? withWebmDuration(blob, total) : blob;
  } finally {
    signal?.removeEventListener("abort", cancel);
    document.removeEventListener("visibilitychange", visibility);
    clearTimeout(timeout);
    cancelAnimationFrame(frame);
    if (recorder) {
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
      if (recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // A failed encoder may already be stopping. Still release its tracks.
        }
      }
    }
    stream?.getVideoTracks().forEach((item) => item.stop());
    destination?.stream.getTracks().forEach((item) => item.stop());
    source?.disconnect();
    if (audio) {
      audio.onstatechange = null;
      void audio.close().catch(() => {});
    }
  }
}
