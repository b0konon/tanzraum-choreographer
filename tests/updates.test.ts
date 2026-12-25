import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { build, buildLabel } from "../src/build";
import { edit, flushEdits, get, init, set } from "../src/editor";
import { startExport } from "../src/exportJob";
import { setLanguage } from "../src/i18n";
import { sample } from "../src/model";
import { pdfFailure } from "../src/plans";
import { AppVersion } from "../src/Projects";
import { library } from "../src/storage";
import { UpdateBar } from "../src/UpdateNotice";

type Updates = typeof import("../src/updates");
class Worker extends EventTarget {
  state = "installing";
  postMessage = vi.fn();
  become(state: string) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}
class Registration extends EventTarget {
  installing: Worker | null = null;
  waiting: Worker | null = null;
  active: Worker | null = null;
  update = vi.fn(async () => {});
  find() {
    const worker = (this.installing = new Worker());
    this.dispatchEvent(new Event("updatefound"));
    return worker;
  }
  install(worker = this.find()) {
    this.installing = null;
    this.waiting = worker;
    worker.become("installed");
    return worker;
  }
}
let registration: Registration,
  container: EventTarget & { register: ReturnType<typeof vi.fn> },
  page: EventTarget & { hidden: boolean },
  view: EventTarget,
  reload: ReturnType<typeof vi.fn>,
  updates: Updates;

const state = () => updates.useUpdates.getState();
const rename = (title: string) =>
  edit((draft) => {
    draft.title = title;
  });
function takeOver() {
  container.dispatchEvent(new Event("controllerchange"));
}
/** Starts with a build that is already in use. */
async function start(active = true) {
  if (active) registration.active = new Worker();
  await updates.startUpdates("/app/sw.js");
}

beforeEach(async () => {
  registration = new Registration();
  reload = vi.fn();
  view = new EventTarget();
  page = Object.assign(new EventTarget(), { hidden: false });
  container = Object.assign(new EventTarget(), {
    register: vi.fn(async () => registration),
  });
  vi.stubGlobal("navigator", { serviceWorker: container, language: "en" });
  vi.stubGlobal("document", page);
  vi.stubGlobal("addEventListener", view.addEventListener.bind(view));
  vi.stubGlobal("location", { reload });
  setLanguage("en");
  await library.create({ data: sample() });
  await init();
  updates = await import("../src/updates");
  updates.useUpdates.setState(updates.useUpdates.getInitialState(), true);
});
afterEach(() => {
  set({ busy: false, playing: false });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("the first installation offers nothing", async () => {
  registration.installing = new Worker();
  await start(false);
  const worker = registration.installing;
  registration.install(worker);
  expect(state().waiting).toBe(false);
  registration.waiting = null;
  registration.active = worker;
  worker.become("activating");
  container.dispatchEvent(new Event("controllerchange"));
  expect(state()).toMatchObject({ waiting: false, outdated: false });
  // The same page does fall behind when a later build takes over.
  container.dispatchEvent(new Event("controllerchange"));
  expect(state().outdated).toBe(true);
  expect(registration.update).not.toHaveBeenCalled();
  expect(container.register).toHaveBeenCalledWith("/app/sw.js", {
    updateViaCache: "none",
  });
});

test("a build is offered whether it waited at launch or arrived later", async () => {
  registration.waiting = new Worker();
  await start();
  expect(state().waiting).toBe(true);
  updates.dismissUpdate();
  expect(state().dismissed).toBe(true);
  registration.install();
  expect(state()).toMatchObject({ waiting: true, dismissed: false });
  expect(reload).not.toHaveBeenCalled();
});

test("a build that was still downloading at launch is offered too", async () => {
  const worker = (registration.installing = new Worker());
  await start();
  expect(state().waiting).toBe(false);
  registration.install(worker);
  expect(state().waiting).toBe(true);
});

test("updating stores pending edits first and reloads once", async () => {
  await start();
  const worker = registration.install();
  rename("Pending");
  expect(get().unsaved).toBe(true);
  worker.postMessage.mockImplementation(() => {
    expect(get()).toMatchObject({ unsaved: false, busy: true });
    takeOver();
    takeOver();
  });
  await Promise.all([updates.applyUpdate(), updates.applyUpdate()]);
  expect(worker.postMessage.mock.calls).toEqual([["skipWaiting"]]);
  expect(reload).toHaveBeenCalledTimes(1);
  expect((await library.list())[0].data.title).toBe("Pending");
});

test("a failed save keeps the page and the old build", async () => {
  await start();
  const worker = registration.install();
  vi.spyOn(library, "save").mockRejectedValue(Error("Disk full"));
  rename("Precious");
  await updates.applyUpdate();
  expect(state()).toMatchObject({ problem: "unsaved", updating: false });
  expect(get()).toMatchObject({ saveError: "Disk full", busy: false });
  expect(worker.postMessage).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
});

test("an edit that fails to save during the switch still prevents the reload", async () => {
  await start();
  registration.install().postMessage.mockImplementation(() => {
    vi.spyOn(library, "save").mockRejectedValue(Error("Disk full"));
    rename("Late");
    takeOver();
  });
  await updates.applyUpdate();
  expect(reload).not.toHaveBeenCalled();
  expect(state().outdated).toBe(true);
  expect(state().problem).toBe("unsaved");
  expect(get().busy).toBe(false);
});

test("exports and project changes hold an update back", async () => {
  await start();
  const worker = registration.install();
  const stop = startExport(
    { data: sample(), options: { format: "project", track: null } },
    60_000,
    () => {},
    () => {},
  );
  await updates.applyUpdate();
  expect(state().problem).toBe("exporting");
  stop();
  set({ busy: true });
  await updates.applyUpdate();
  expect(state().problem).toBe("busy");
  set({ busy: false });
  await new Promise<void>((done) =>
    startExport(
      { data: sample(), options: { format: "project", track: null } },
      0,
      () => done(),
      () => {},
    ),
  );
  expect(worker.postMessage).not.toHaveBeenCalled();
  worker.postMessage.mockImplementation(takeOver);
  await updates.applyUpdate();
  expect(reload).toHaveBeenCalledTimes(1);
});

test("a worker that never takes over gives the page back", async () => {
  await start();
  registration.install();
  await flushEdits();
  vi.useFakeTimers();
  const update = updates.applyUpdate();
  await vi.advanceTimersByTimeAsync(20_000);
  await update;
  expect(state()).toMatchObject({ problem: "failed", updating: false });
  expect(get().busy).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

test("a tab left behind by another one says so and can still update", async () => {
  await start();
  registration.install();
  updates.dismissUpdate();
  registration.waiting = null;
  takeOver();
  expect(state().outdated).toBe(true);
  expect(state().dismissed).toBe(false);
  expect(reload).not.toHaveBeenCalled();
  expect(pdfFailure(TypeError("Failed to fetch"))).toContain("tap Update");
  updates.dismissUpdate();
  view.dispatchEvent(new Event("vite:preloadError"));
  expect(state().dismissed).toBe(false);
  await updates.applyUpdate();
  expect(reload).toHaveBeenCalledTimes(1);
});

test("returning to the app checks for a build at most once a minute", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const show = (hidden = false) => {
    page.hidden = hidden;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  // Earlier tests in this file already checked.
  vi.setSystemTime(Date.now() + 61_000);
  await start();
  expect(registration.update).toHaveBeenCalledTimes(1);
  show();
  expect(registration.update).toHaveBeenCalledTimes(1);
  vi.setSystemTime(Date.now() + 61_000);
  show(true);
  expect(registration.update).toHaveBeenCalledTimes(1);
  registration.update.mockRejectedValueOnce(TypeError("offline"));
  show();
  expect(registration.update).toHaveBeenCalledTimes(2);
  await new Promise((done) => setTimeout(done));
  show();
  expect(registration.update).toHaveBeenCalledTimes(3);
});

test("a drag or playback keeps the notice from moving the stage", async () => {
  await start();
  const pointer = (type: string) =>
    view.dispatchEvent(
      Object.assign(new Event(type), { pointerId: 1, isPrimary: true }),
    );
  expect(updates.calm()).toBe(true);
  pointer("pointerdown");
  expect(updates.calm()).toBe(false);
  pointer("pointercancel");
  expect(updates.calm()).toBe(true);
  set({ playing: true });
  expect(updates.calm()).toBe(false);
});

test("the notice is a status with named buttons in both languages", () => {
  const bar = (shown: boolean) =>
    renderToStaticMarkup(createElement(UpdateBar, { shown }));
  expect(bar(false)).toContain('<span role="status"></span>');
  expect(bar(false)).not.toContain("<button");
  expect(bar(true)).toContain('role="status">A new version is ready<');
  expect(bar(true)).toContain('aria-label="Not now"');
  setLanguage("de");
  expect(bar(true)).toContain('role="status">Eine neue Version ist bereit<');
  expect(bar(true)).toContain("Aktualisieren");
});

test("the running build can be read out and copied", () => {
  expect(build.id).toMatch(/^([0-9a-f]{7}\+?|local)$/);
  expect(buildLabel({ id: "a0ee8cf", date: "2026-12-25" })).toBe(
    "App version a0ee8cf · Dec 25, 2026",
  );
  expect(buildLabel({ id: "local", date: null })).toBe("App version local");
  setLanguage("de");
  expect(buildLabel({ id: "a0ee8cf", date: "2026-12-25" })).toBe(
    "App-Version a0ee8cf · 25.12.2026",
  );
  expect(renderToStaticMarkup(createElement(AppVersion))).toContain(build.id);
  expect(readFileSync("src/update-notice.css", "utf8")).toMatch(
    /\.appVersion > span \{[^}]*user-select: text/,
  );
});
