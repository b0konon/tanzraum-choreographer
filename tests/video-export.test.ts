import { afterEach, expect, test, vi } from "vitest";
import { createExport, videoSupported } from "../src/exportFiles";
import { sample } from "../src/model";

const draw = vi.fn();
vi.mock("../src/videoFrame", () => ({ prepareVideoFrame: async () => draw }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  draw.mockReset();
});

const silent = { format: "video", track: null } as const;

function browser() {
  let seconds = 0;
  let next: () => void;
  const video = { stop: vi.fn() };
  const stream = { getVideoTracks: () => [video], addTrack: vi.fn() };
  class Canvas {
    width = 0;
    height = 0;
    getContext() {
      return {};
    }
    captureStream() {
      return stream;
    }
  }
  const canvas = new Canvas();
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    createElement: () => canvas,
  });
  const start = vi.fn();
  const stop = vi.fn();
  class Recorder {
    static isTypeSupported = (type: string) => type.startsWith("video/webm");
    state = "recording";
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    start = start;
    stop() {
      stop();
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["recorded"]) });
      this.onstop?.();
    }
  }
  vi.stubGlobal("document", doc);
  vi.stubGlobal("HTMLCanvasElement", Canvas);
  vi.stubGlobal("MediaRecorder", Recorder);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => {
    next = fn;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.spyOn(performance, "now").mockImplementation(() => seconds * 1000);
  return {
    canvas,
    doc,
    stream,
    video,
    start,
    stop,
    advance(time: number) {
      seconds = time;
      next();
    },
  };
}

test("video support can be checked without a browser", () => {
  expect(videoSupported()).toBe(false);
  expect(videoSupported).not.toThrow();
});

test("records the entire routine, including the final hold, without audio", async () => {
  const b = browser();
  expect(videoSupported()).toBe(true);
  const data = sample();
  data.title = "My/Dance";
  data.forms = data.forms.slice(0, 2);
  data.forms[0].duration = 1;
  data.forms[1].duration = 2;
  const onProgress = vi.fn();
  const result = createExport(data, { ...silent, onProgress });
  await vi.waitFor(() => expect(b.start).toHaveBeenCalled());
  expect(b.canvas).toMatchObject({ width: 1280, height: 720 });
  b.advance(1);
  expect(b.stop).not.toHaveBeenCalled();
  b.advance(3.01);
  const file = await result;
  expect(file.name).toBe("My_Dance.webm");
  expect(file.type).toBe("video/webm");
  expect(await file.text()).toBe("recorded");
  expect(onProgress.mock.calls).toEqual([
    [0, 3],
    [1, 3],
    [3, 3],
  ]);
  expect(draw.mock.calls.map(([, t]) => t)).toEqual([0, 1, 3]);
  expect(b.stream.addTrack).not.toHaveBeenCalled();
  expect(b.video.stop).toHaveBeenCalledOnce();
});

test.each(["abort", "hidden", "render"] as const)(
  "discards interrupted recordings on %s",
  async (reason) => {
    const b = browser();
    const controller = new AbortController();
    const result = createExport(sample(), {
      ...silent,
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(b.start).toHaveBeenCalled());
    if (reason === "abort") controller.abort();
    if (reason === "hidden") {
      b.doc.hidden = true;
      b.doc.dispatchEvent(new Event("visibilitychange"));
    }
    if (reason === "render") {
      draw.mockImplementationOnce(() => {
        throw Error("Render failed");
      });
      b.advance(1);
    }
    await expect(result).rejects.toThrow(/abort|visible|Render failed/i);
    expect(b.stop).toHaveBeenCalledOnce();
    expect(b.video.stop).toHaveBeenCalledOnce();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
  },
);

test("activates audio before yielding and cancels pending preparation", async () => {
  const b = browser();
  const resume = vi.fn(() => new Promise<void>(() => {}));
  const close = vi.fn(async () => {});
  vi.stubGlobal(
    "AudioContext",
    class {
      resume = resume;
      close = close;
    },
  );
  const controller = new AbortController();
  const result = createExport(sample(), {
    format: "video",
    track: new File([], "music.wav"),
    signal: controller.signal,
  });
  expect(resume).toHaveBeenCalledOnce();
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: "AbortError" });
  expect(close).toHaveBeenCalledOnce();
  expect(b.start).not.toHaveBeenCalled();
});

test("uses the audio clock through silence after a short track and releases both tracks", async () => {
  const b = browser();
  const audioTrack = { stop: vi.fn() };
  const destination = {
    stream: {
      getAudioTracks: () => [audioTrack],
      getTracks: () => [audioTrack],
    },
  };
  const source = { start: vi.fn(), connect: vi.fn(), disconnect: vi.fn() };
  const close = vi.fn(async () => {});
  let time = 10;
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      resume = async () => {};
      decodeAudioData = async () => ({ duration: 0.5 });
      createBufferSource = () => source;
      createMediaStreamDestination = () => destination;
      get currentTime() {
        return time;
      }
      close = close;
    },
  );
  const data = sample();
  data.forms = [{ ...data.forms[0], duration: 2 }];
  const result = createExport(data, {
    format: "video",
    track: new File(["audio"], "clip.wav"),
  });
  await vi.waitFor(() => expect(b.start).toHaveBeenCalled());
  expect(source.start).toHaveBeenCalledWith(10, 0, 2);
  expect(source.connect).toHaveBeenCalledWith(destination);
  expect(b.stream.addTrack).toHaveBeenCalledWith(audioTrack);
  time = 11;
  b.advance(5);
  expect(draw).toHaveBeenLastCalledWith({}, 1);
  expect(b.stop).not.toHaveBeenCalled();
  time = 12;
  b.advance(6);
  await result;
  expect(audioTrack.stop).toHaveBeenCalledOnce();
  expect(b.video.stop).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});
