import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { MusicChoice } from "../src/VideoFields";

const { scrollIntoView, effect } = vi.hoisted(() => ({
  scrollIntoView: vi.fn(async () => {}),
  effect: vi.fn((setup: () => unknown) => setup()),
}));

vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useRef: () => ({ current: { scrollIntoView } }),
  useEffect: effect,
}));

test("the music option never registers a scroll promise as React cleanup", () => {
  renderToStaticMarkup(
    createElement(MusicChoice, {
      id: "videoMusic",
      name: "Include music",
      about: "Optional",
      track: null,
      checked: false,
      onChange: () => {},
    }),
  );
  expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  expect(effect.mock.results[0].value).toBeUndefined();
});
