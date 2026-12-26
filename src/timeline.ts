export type Viewport = { start: number; span: number };

function clamp(value: number, min: number, max: number) {
  return Number.isNaN(value) ? min : Math.max(min, Math.min(max, value));
}

export function fitView(total: number): Viewport {
  return { start: 0, span: Number.isFinite(total) ? Math.max(0, total) : 0 };
}

export function clampView(view: Viewport, total: number): Viewport {
  const end = fitView(total).span;
  const span = clamp(view.span, Math.min(end, 1), end);
  return { start: clamp(view.start, 0, end - span), span };
}

export function timeAt(view: Viewport, x: number): number {
  return view.start + view.span * clamp(x, 0, 1);
}

/** The inverse of timeAt, without stopping at the edges of the view. */
export const place = (view: Viewport, time: number) =>
  view.span ? (time - view.start) / view.span : 0;
export const percent = (x: number) => 100 * x + "%";

/** "0:05" instead of "00:05". */
export const brief = (time: string) => time.replace(/^0(?=\d:)/, "");

/** Shows the whole song, also when its length changes. */
export const whole: Viewport = { start: 0, span: Infinity };

/**
 * How a song starts out. A long one shows only its beginning, so that a typical
 * formation still gets `least` pixels for its picture and name.
 */
export function openingView(
  total: number,
  typical: number, // Seconds.
  width: number,
  least = 136,
): Viewport {
  const span = (width / least) * typical;
  // Hiding just a little would only be a nuisance.
  return span > 0 && span < 0.8 * total ? { start: 0, span } : fitView(total);
}

export function zoomView(
  view: Viewport,
  total: number,
  factor: number,
  anchor: number,
): Viewport {
  const current = clampView(view, total);
  if (!(factor > 0) || !Number.isFinite(factor)) return current;
  const { span } = clampView({ start: 0, span: current.span / factor }, total);
  const start = current.start + (current.span - span) * clamp(anchor, 0, 1);
  return clampView({ start, span }, total);
}

export function panView(view: Viewport, total: number, delta: number): Viewport {
  const { start, span } = clampView(view, total);
  return clampView({ start: start + (Number.isFinite(delta) ? delta : 0), span }, total);
}

// Leave room for time labels and align ticks to the same grid while panning.
export function ticks(view: Viewport, width: number): number[] {
  const { start, span } = view;
  if (!(span > 0 && width > 0) || !Number.isFinite(start + span + width))
    return [];
  const target = span / Math.max(1, width / 64);
  const unit = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map((n) => n * unit).find((s) => s >= target);
  if (!step) return [];
  const first = Math.ceil(start / step - 1e-9);
  const last = Math.floor((start + span) / step + 1e-9);
  const result: number[] = [];
  for (let i = 0; i <= last - first; i++)
    result.push(Number(((first + i) * step).toPrecision(14)));
  return result;
}

// Keep 10 ms detail for up to an hour, then widen bins uniformly.
const maxPeaks = 360_000;

export function buildPeaks(samples: Float32Array, sampleRate: number): number[] {
  if (!(sampleRate > 0) || !Number.isFinite(sampleRate)) return [];
  const count = Math.min(
    maxPeaks,
    samples.length,
    Math.ceil((samples.length * 100) / sampleRate),
  );
  const peaks = new Array<number>(count);
  let largest = 0;
  let index = 0;
  for (let i = 0; i < count; i++) {
    const end = Math.ceil(((i + 1) * samples.length) / count);
    let peak = 0;
    for (; index < end; index++) {
      const value = Math.abs(samples[index]);
      if (value > peak && Number.isFinite(value)) peak = value;
    }
    peaks[i] = peak;
    largest = Math.max(largest, peak);
  }
  if (largest > 0)
    for (let i = 0; i < count; i++) peaks[i] /= largest;
  return peaks;
}

export function visiblePeaks(
  peaks: number[],
  duration: number,
  view: Viewport,
  width: number,
): number[] {
  if (!(width > 0) || !Number.isFinite(width)) return [];
  const pixels = new Array<number>(Math.floor(width)).fill(0);
  if (!peaks.length || !(duration > 0 && view.span > 0)) return pixels;

  // Snap floating-point noise at exact bin boundaries to avoid leaking
  // a transient into the adjacent pixel or past the end of the track.
  function boundary(x: number) {
    const time = view.start + (x * view.span) / pixels.length;
    const bin = clamp((time * peaks.length) / duration, 0, peaks.length);
    const nearest = Math.round(bin);
    return Math.abs(bin - nearest) < 1e-9 ? nearest : bin;
  }

  let left = boundary(0);
  for (let x = 0; x < pixels.length && left < peaks.length; x++) {
    const right = boundary(x + 1);
    let max = 0;
    for (let i = Math.floor(left); i < right; i++)
      max = Math.max(max, peaks[i]);
    pixels[x] = max;
    left = right;
  }
  return pixels;
}
