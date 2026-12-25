import "fake-indexeddb/auto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  activeId,
  addProject,
  edit,
  get,
  historyStep,
  init,
  listProjects,
  open,
  saveAsCopy,
  useEditor,
} from "../src/editor";
import { example } from "../src/example";
import { GettingStarted } from "../src/GettingStarted";
import {
  basicsDone,
  greet,
  keepGuide,
  projectStarted,
  rehearsalStarted,
  setGuide,
  showGuide,
  steps,
  upcoming,
  useGuide,
} from "../src/guide";
import { sample, type Routine } from "../src/model";
import { newRoutine, numberedDancers } from "../src/newRoutine";
import { library } from "../src/storage";

const fresh = { created: true, stored: true, legacy: false };
const blank = (count = 8) =>
  newRoutine({
    title: "Mine",
    stage: { width: 10, depth: 7, speed: 2, spacing: 0.8 },
    dancers: numberedDancers(count),
  });
const done = (data: Routine, music = false, rehearsed = false) =>
  steps(data, music, rehearsed)
    .filter((step) => step.done)
    .map(({ id }) => id);

let kept: Record<string, string>;
beforeEach(() => {
  kept = {};
  vi.stubGlobal(
    "localStorage",
    new Proxy(kept, {
      get: (_, name) =>
        name === "getItem"
          ? (key: string) => kept[key] ?? null
          : name === "setItem"
            ? (key: string, value: string) => void (kept[key] = value)
            : undefined,
    }),
  );
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("alert", vi.fn());
  open(null);
  useGuide.setState(useGuide.getInitialState());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Reads what was kept, as after a reload. */
function reload(found: Parameters<typeof greet>[0]) {
  open(null);
  const stored = kept["tanzraum-guide"];
  useGuide.setState(useGuide.getInitialState());
  if (stored) kept["tanzraum-guide"] = stored;
  greet(found);
}
const opened = { created: false, stored: true, legacy: false };

// Runs first, while the library is still empty.
test("only the very first project reports that it was created", async () => {
  expect(await init()).toEqual(fresh);
  expect(get().data).toEqual(example());
  expect(await init()).toEqual(opened);
});

test("the welcome returns after a reload until something was chosen", () => {
  greet(fresh);
  expect(get().panel).toBe("welcome");
  // A reload doesn't close the dialog first.
  const pending = kept["tanzraum-guide"];
  open(null);
  kept["tanzraum-guide"] = pending;
  greet(opened);
  expect(get().panel).toBe("welcome");
  open("newProject");
  reload(opened);
  expect(get().panel).toBeNull();
  reload(fresh);
  expect(get().panel).toBeNull();
});

test("people who already have projects are never welcomed", () => {
  greet(opened);
  expect(get().panel).toBeNull();
  expect(useGuide.getState()).toMatchObject({ waiting: false, shown: false });
  kept = {};
  greet({ ...fresh, legacy: true });
  expect(get().panel).toBeNull();
});

test("without a library, earlier settings show a returning visitor", () => {
  const lost = { created: false, stored: false, legacy: false };
  kept["tanzraum-theme"] = "dark";
  greet(lost);
  expect(get().panel).toBeNull();
  delete kept["tanzraum-theme"];
  delete kept["tanzraum-guide"];
  greet(lost);
  expect(get().panel).toBe("welcome");
});

test("the welcome works when the browser blocks local storage", () => {
  vi.stubGlobal("localStorage", undefined);
  greet(fresh);
  expect(get().panel).toBe("welcome");
  open(null);
  expect(useGuide.getState().welcome).toBe(false);
});

test("steps follow the project and undo", async () => {
  await library.create({ data: blank() });
  await init();
  const list = () => done(get().data);
  expect(list()).toEqual([]);
  edit((d) => d.dancers.forEach((dancer) => (dancer.name = "Kim")));
  expect(list()).toEqual(["names"]);
  edit((d) => (d.forms[0].points[0] = [20, 20]));
  expect(list()).toEqual(["names", "places"]);
  historyStep();
  expect(list()).toEqual(["names"]);
  // A copy alone leads nowhere yet.
  edit((d) => d.forms.push(structuredClone(d.forms[0])));
  expect(list()).toEqual(["names"]);
  edit((d) => (d.forms[1].points[0] = [20, 20]));
  expect(list()).toEqual(["names", "places", "next"]);
  expect(done(get().data, true, true)).toHaveLength(5);
});

test("a changed cast alone doesn't count as opening positions", () => {
  const data = blank(9);
  data.forms[0].points.splice(3, 1);
  data.dancers.splice(3, 1);
  expect(done(data)).toEqual([]);
  data.forms[0].wings = data.dancers.map((_, i) => (i ? null : "left"));
  expect(done(data)).toEqual(["places"]);
});

test("skipped steps come up again at the end", () => {
  const data = blank();
  const next = (...args: [boolean, boolean]) =>
    upcoming(steps(data, ...args))?.id;
  expect(next(false, false)).toBe("music");
  data.dancers.forEach((dancer) => (dancer.name = "Kim"));
  expect(next(false, false)).toBe("places");
  data.forms.push({ ...data.forms[0], points: sample().forms[0].points });
  expect(basicsDone(steps(data, false, false))).toBe(false);
  expect(basicsDone(steps(data, false, true))).toBe(true);
  expect(next(false, true)).toBe("music");
  expect(next(true, true)).toBeUndefined();
});

test("only the first project of a new person gets the checklist", async () => {
  await init();
  greet(fresh);
  const examples = activeId();
  expect(useGuide.getState().project).toBe(examples);
  expect(await addProject(() => ({ data: blank() }))).toBe(true);
  projectStarted();
  const mine = activeId();
  expect(mine).not.toBe(examples);
  expect(useGuide.getState()).toMatchObject({ project: mine, shown: true });
  rehearsalStarted();
  setGuide({ shown: false });
  await addProject(() => ({ data: blank() }));
  projectStarted();
  expect(useGuide.getState()).toMatchObject({ project: mine, shown: false });
  // From the projects dialog it opens for any project, starting over.
  showGuide();
  expect(useGuide.getState()).toMatchObject({
    project: activeId(),
    shown: true,
    rehearsed: false,
  });
  reload(opened);
  expect(useGuide.getState()).toMatchObject({
    project: activeId(),
    shown: true,
  });
});

test("without storage a new project replaces the untouched example", async () => {
  vi.spyOn(library, "initialize").mockRejectedValue(Error("Unavailable"));
  vi.spyOn(library, "create").mockRejectedValue(Error("Unavailable"));
  expect(await init()).toMatchObject({ created: false, stored: false });
  greet({ created: false, stored: false, legacy: false });
  expect(await addProject(() => ({ data: blank() }))).toBe(true);
  projectStarted();
  expect(get()).toMatchObject({ busy: false, panel: null, unsaved: true });
  expect(get().data.title).toBe("Mine");
  expect(get().saveError).toBeTruthy();
  expect(useGuide.getState()).toMatchObject({ project: 0, shown: true });
  // From here on there is work to lose.
  edit((d) => (d.title = "Changed"));
  await listProjects();
  expect(await addProject(() => ({ data: blank() }))).toBe(false);
  expect(get().data.title).toBe("Changed");
  expect(alert).toHaveBeenCalledOnce();
  // Once saving works again, the checklist follows the rescued copy.
  vi.restoreAllMocks();
  await keepGuide(saveAsCopy);
  expect(activeId()).toBeDefined();
  expect(useGuide.getState().project).toBe(activeId());
});

test("a file that can't be opened leaves the welcome open", async () => {
  await init();
  greet(fresh);
  const before = activeId();
  expect(await addProject(() => Promise.reject(Error("Broken")))).toBe(false);
  expect(alert).toHaveBeenCalledWith("Broken");
  expect(get().panel).toBe("welcome");
  expect(activeId()).toBe(before);
});

/** Server rendering reads the initial state of a store. */
function render() {
  Object.assign(useEditor.getInitialState(), get());
  Object.assign(useGuide.getInitialState(), useGuide.getState());
  return renderToStaticMarkup(
    createElement(GettingStarted, { onRehearse: () => {} }),
  );
}
test("the bar names the next step, the example and the end", async () => {
  await library.create({ data: blank() });
  await init();
  setGuide({ project: null, shown: true });
  expect(render()).toBe("");
  showGuide();
  const list = render();
  expect(list).toContain('aria-label="0 of 5 steps done"');
  expect(list).toContain("Import your music");
  expect(list.match(/data-step=/g)).toHaveLength(5);
  expect(list).toMatch(/data-step="music"[^>]*aria-current="step"/);
  setGuide({ small: true });
  expect(render()).not.toContain("data-step");
  edit((d) => {
    d.forms.push({ ...d.forms[0], points: sample().forms[0].points });
  });
  rehearsalStarted();
  expect(render()).toContain("Show me");
  setGuide({ pointed: true });
  expect(render()).not.toContain("Show me");
  await library.create({ data: example() });
  await init();
  showGuide();
  expect(render()).toContain("This is an example");
  expect(render()).not.toContain("steps done");
});
