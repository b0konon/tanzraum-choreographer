import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, expect, test, vi } from "vitest";
import { seek, set, useEditor } from "../src/editor";
import { sample, type CountMarker } from "../src/model";

// The player and theme touch the browser as soon as they load.
vi.stubGlobal("Audio", class {});
let view: typeof import("../src/RehearsalCount"),
  page: typeof import("../src/RehearsalView");
beforeAll(async () => {
  view = await import("../src/RehearsalCount");
  page = await import("../src/RehearsalView");
});

const marks: CountMarker[] = [
  { id: "a", time: 2, count: 1, note: "Chorus <starts>" },
  { id: "b", time: 2.5, count: 2 },
  { id: "c", time: 6, count: 7 },
];
/** Server rendering reads the store's initial state. */
function render(time: number, counts: CountMarker[] | undefined = marks) {
  set({ data: { ...sample(), counts } });
  seek(time);
  Object.assign(useEditor.getInitialState(), useEditor.getState());
  return renderToStaticMarkup(createElement(view.RehearsalCount));
}
const shown = (html: string) => html.match(/<b[^>]*>(.*?)<\/b>/)![1];

test("shows the last count marked at or before the playhead", () => {
  const html = render(2);
  expect(shown(html)).toBe("1");
  expect(html).toContain("Last marked count");
  expect(html).toContain("at 0:02.0");
  expect(html).toContain("Chorus &lt;starts&gt;");
  expect(shown(render(2.499))).toBe("1");
  expect(shown(render(2.5))).toBe("2");
  expect(render(2.5)).not.toContain("Chorus");
});

test("never fills in counts between or after the marked ones", () => {
  for (const time of [3, 3.5, 4, 5.99]) expect(shown(render(time))).toBe("2");
  for (const time of [6.5, 20, 48]) {
    expect(shown(render(time))).toBe("7");
    expect(render(time)).toContain("at 0:06.0");
  }
});

test("follows jumps back, as loops and seeks make them", () => {
  expect(shown(render(6))).toBe("7");
  expect(shown(render(2.2))).toBe("1");
  const before = render(0);
  expect(shown(before)).toBe("–");
  expect(before).toContain("None yet");
});

test("eight dots show the place in the eight-count", () => {
  const dots = (time: number) =>
    [...render(time).matchAll(/<i class="(\w*)"/g)].map((m) => m[1] || "-");
  expect(dots(0)).toEqual(Array(8).fill("-"));
  expect(dots(2)).toEqual(["now", ...Array(7).fill("-")]);
  expect(dots(6)).toEqual([...Array(6).fill("past"), "now", "-"]);
});

test("explains the number unless it was only just marked", () => {
  const live = (time: number, playing: boolean) => {
    set({ playing });
    return render(time).includes('class="live"');
  };
  expect(live(2.2, false)).toBe(false);
  expect(live(2.2, true)).toBe(true);
  expect(live(1, true)).toBe(false);
  // The marks end at 6 seconds. It isn't a seven any more by now.
  expect(live(12, true)).toBe(false);
  set({ playing: false });
  // Screen readers get the words either way.
  expect(render(2.2)).toContain("Last marked count");
});

test("keeps room for notes only if the routine has some", () => {
  expect(render(6)).toContain('class="rehearseCount noted"');
  expect(render(6, marks.slice(1))).toContain('class="rehearseCount"');
});

test("adds to the rehearsal view, and leaves it alone without counts", () => {
  const whole = () =>
    renderToStaticMarkup(
      createElement(page.RehearsalView, { onExit: () => {} }),
    );
  render(3);
  const { data } = useEditor.getState(),
    cues = [{ id: "q", text: "Arms up", start: 2, end: 5, target: "all" as const }];
  Object.assign(useEditor.getInitialState(), { data: { ...data, cues } });
  const html = whole();
  expect(html).toContain("Last marked count");
  expect(html).toContain("Arms up");
  expect(html).toContain(data.forms[0].note);
  expect(html.replace("\u00a0", " ")).toContain(page.nextCue(data, 0, 3));
  expect(render(3, [])).toBe("");
  expect(whole()).not.toContain("rehearseCount\"");
  const empty = whole();
  render(3, []);
  delete useEditor.getInitialState().data.counts;
  expect(whole()).toBe(empty);
});
