import { expect, test } from "vitest";
import {
  buildPeaks,
  clampView,
  fitView,
  panView,
  ticks,
  timeAt,
  visiblePeaks,
  zoomView,
} from "../src/timeline";

test("empty and subsecond timelines always fit", () => {
  for (const total of [0, 0.4]) {
    const view = { start: 0, span: total };
    expect(fitView(total)).toEqual(view);
    expect(zoomView(view, total, 10, 0.3)).toEqual(view);
    expect(panView(view, total, 3)).toEqual(view);
  }
  expect(fitView(NaN)).toEqual(fitView(0));
  expect(clampView({ start: 8, span: 0 }, 5)).toEqual({ start: 4, span: 1 });
  expect(clampView({ start: -1, span: 20 }, 5)).toEqual(fitView(5));
});

test("zoom retains the time under the pointer even at minimum span", () => {
  const view = { start: 120, span: 60 };
  for (const anchor of [0, 0.23, 0.5, 1]) {
    const zoomed = zoomView(view, 3600, 4, anchor);
    expect(zoomed.span).toBe(15);
    expect(timeAt(zoomed, anchor)).toBeCloseTo(timeAt(view, anchor));
    expect(zoomView(zoomed, 3600, 0.25, anchor)).toEqual(view);
    const closest = zoomView(view, 3600, 1000, anchor);
    expect(closest.span).toBe(1);
    expect(timeAt(closest, anchor)).toBeCloseTo(timeAt(view, anchor));
  }
  expect(zoomView(view, 3600, 0, 1)).toEqual(view);
  expect(zoomView(view, 3600, 0.001, 1)).toEqual(fitView(3600));
});

test("pan and pointer positions stop at their respective bounds", () => {
  const view = { start: 20, span: 10 };
  expect(panView(view, 60, 12)).toEqual({ start: 32, span: 10 });
  expect(panView(view, 60, -50).start).toBe(0);
  expect(panView(view, 60, 50).start).toBe(50);
  expect(timeAt(view, -1)).toBe(20);
  expect(timeAt(view, 2)).toBe(30);
  expect(zoomView(view, 60, 2, 2).start).toBe(25);
});

test("ticks follow absolute fractional seconds and adapt to available space", () => {
  const view = { start: 12.3, span: 1 };
  expect(ticks(view, 400)).toEqual([12.4, 12.6, 12.8, 13, 13.2]);
  expect(ticks(view, 800)).toHaveLength(11);
  expect(ticks(fitView(18000), 800).length).toBeLessThanOrEqual(11);
  expect(ticks(view, 0)).toEqual([]);
  expect(ticks(fitView(0), 400)).toEqual([]);
});

test("peaks preserve isolated negative samples and normalize across all bins", () => {
  const samples = new Float32Array(16000);
  samples[159] = -0.5;
  samples[160] = 0.25;
  samples[15999] = -0.125;
  const peaks = buildPeaks(samples, 16000);
  expect(peaks).toHaveLength(100);
  expect(peaks.slice(0, 3)).toEqual([1, 0.5, 0]);
  expect(peaks.at(-1)).toBe(0.25);
  expect(buildPeaks(new Float32Array(161), 16000)).toEqual([0, 0]);
  expect(buildPeaks(new Float32Array(), 16000)).toEqual([]);
  expect(buildPeaks(samples, 0)).toEqual([]);
});

test("a four-hour track retains its final transient within the memory cap", () => {
  const samples = new Float32Array(4 * 3600 * 100);
  samples[samples.length - 1] = -1;
  const peaks = buildPeaks(samples, 100);
  expect(peaks).toHaveLength(360000);
  expect(visiblePeaks(peaks, 14400, { start: 14399, span: 1 }, 4))
    .toEqual([0, 0, 0, 1]);
});

test("pixels take the maximum of overlapping bins and silence outside audio", () => {
  const peaks = [0.1, 0.6, 1, 0.3];
  expect(visiblePeaks(peaks, 4, fitView(4), 2)).toEqual([0.6, 1]);
  expect(visiblePeaks(peaks, 4, { start: 1, span: 2 }, 4))
    .toEqual([0.6, 0.6, 1, 1]);
  expect(visiblePeaks(peaks, 4, { start: 2.5, span: 4 }, 4))
    .toEqual([1, 0.3, 0, 0]);
  expect(visiblePeaks(peaks, 0.4, { start: 0.3, span: 0.2 }, 2))
    .toEqual([0.3, 0]);
  expect(visiblePeaks([], 0, fitView(1), 2.5)).toEqual([0, 0]);
  expect(visiblePeaks(peaks, 4, fitView(4), 0)).toEqual([]);
});
