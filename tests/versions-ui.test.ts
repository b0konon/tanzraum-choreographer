import "fake-indexeddb/auto";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as editor from "../src/editor";
import { sample } from "../src/model";
import { deleteWarning, Projects } from "../src/Projects";
import type { VersionInfo } from "../src/storage";
import {
  newestFirst,
  useVersions,
  versionFailure,
  versionNameProblem,
} from "../src/useVersions";
import { savedAt, VersionEntry, Versions } from "../src/Versions";

const mocks = vi.hoisted(() => ({
  listVersions: vi.fn(),
  saveVersion: vi.fn(),
  deleteVersion: vi.fn(),
  restoreVersion: vi.fn(),
}));
vi.mock("../src/editor", async (original) => ({
  ...(await original<typeof import("../src/editor")>()),
  ...mocks,
}));

const nothing = () => {};
const version = (part: Partial<VersionInfo> = {}): VersionInfo => ({
  id: 1,
  projectId: 1,
  name: "Before the finale",
  created: Date.UTC(2026, 11, 20, 12),
  dancers: 8,
  formations: 1,
  music: "",
  ...part,
});
const entry = (part: object = {}) =>
  renderToStaticMarkup(
    createElement(VersionEntry, {
      version: version(),
      confirming: false,
      working: null,
      onConfirm: nothing,
      onRestore: nothing,
      onDelete: nothing,
      ...part,
    }),
  );
const button = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0];

let hook: ReturnType<typeof useVersions>;
let root: Root;
function Probe() {
  hook = useVersions();
  return null;
}
async function mount() {
  // The probe renders no DOM nodes. React only needs an event host.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("window", { document, HTMLIFrameElement: class {} });
  const host = Object.assign(new EventTarget(), {
    nodeType: 1,
    tagName: "DIV",
    ownerDocument: document,
  });
  root = createRoot(host as unknown as HTMLElement);
  await act(async () => root.render(createElement(Probe)));
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.listVersions.mockResolvedValue([]);
  vi.stubGlobal("alert", vi.fn());
});
afterEach(() => {
  act(() => root?.unmount());
  vi.unstubAllGlobals();
});

test("names need 1 to 80 characters after trimming", () => {
  expect(versionNameProblem("  ")).toBe("Enter a name for the version.");
  expect(versionNameProblem(` ${"x".repeat(80)} `)).toBeNull();
  expect(versionNameProblem("x".repeat(81))).toContain("81");
});

test("known errors speak for themselves and technical ones are explained", () => {
  expect(versionFailure(Error("The version no longer exists."), "delete")).toBe(
    "The version no longer exists.",
  );
  const quota = new DOMException("dexie internals", "QuotaExceededError");
  expect(versionFailure(quota, "save")).toMatch(/^Could not save.*free space/);
  expect(versionFailure(new TypeError("x is undefined"), "restore")).toMatch(
    /^Could not restore/,
  );
});

test("the newest version comes first without changing the source list", () => {
  const rows = [
    version({ id: 1, created: 5 }),
    version({ id: 2, created: 9 }),
    version({ id: 3, created: 5 }),
  ];
  expect(newestFirst(rows).map(({ id }) => id)).toEqual([2, 3, 1]);
  expect(rows.map(({ id }) => id)).toEqual([1, 2, 3]);
});

test("an entry shows when it was saved and what it holds", () => {
  const html = entry({ version: version({ music: "finale.mp3" }) });
  expect(html).toContain("Before the finale");
  expect(html).toContain(savedAt(version().created));
  expect(html).toContain("8 dancers · 1 formation<");
  expect(html).toContain("Music: finale.mp3");
  expect(entry()).toContain("No music");
  expect(html).toContain("Restore as copy");
  // The year only shows if it differs.
  const now = new Date(2027, 5, 1);
  expect(savedAt(new Date(2027, 0, 9).getTime(), now)).not.toContain("2027");
  expect(savedAt(new Date(2025, 0, 9).getTime(), now)).toContain("2025");
});

test("deleting asks first and names the version", () => {
  expect(entry()).not.toContain("can’t be undone");
  const html = entry({ confirming: true, failure: "Try later." });
  expect(html).toContain("Delete “Before the finale”?");
  expect(html).toContain("can’t be undone");
  expect(html).toMatch(/role="alert">Try later\./);
  expect(button(html, "version-1-cancel")).toBeDefined();
  expect(button(html, "version-1-restore")).toBeUndefined();
});

test("every action waits while one is running", () => {
  const own = entry({ working: { at: 1, kind: "restore" } });
  expect(own).toContain("Restoring…");
  expect(own).toContain('aria-busy="true"');
  const other = entry({ working: { at: "new", kind: "save" } });
  expect(other).toContain("Restore as copy");
  for (const html of [own, other])
    for (const id of ["version-1-restore", "version-1-delete"])
      expect(button(html, id)).toContain('aria-disabled="true"');
  expect(entry({ confirming: true, working: { at: 1, kind: "delete" } })).toContain(
    "Deleting…",
  );
});

test("My projects leads to the versions of the open project", () => {
  Object.assign(editor.useEditor.getInitialState(), {
    data: { ...sample(), title: "Winter show" },
  });
  const projects = renderToStaticMarkup(createElement(Projects));
  expect(button(projects, "versions")).toBeDefined();
  expect(projects).toContain("Save or restore “Winter show”");
  const html = renderToStaticMarkup(createElement(Versions, { onBack: nothing }));
  expect(html).toContain("“Winter show”");
  expect(html).toContain("Loading versions…");
  expect(html).toContain("in this browser on this device, music included");
  expect(html).toContain("Exported files don’t contain them");
  expect(html).toContain("Deleting the project or clearing site data removes");
  // Nothing here can submit or block the dialog's own form.
  expect(html.match(/<button(?![^>]*type="button")[^>]*>/g)).toEqual([
    '<button class="primary" id="submit">',
  ]);
  expect(html.match(/<input[^>]*>/)![0]).not.toMatch(/ (name|required|maxLength)=/i);
});

test("deleting a project warns about its music and versions", () => {
  expect(deleteWarning("Winter show")).toMatch(
    /“Winter show”.*local music.*all its saved versions.*can’t be undone/,
  );
});

test("saving trims the name, reloads the list and reports it", async () => {
  await mount();
  expect(hook.versions).toEqual([]);
  mocks.saveVersion.mockResolvedValue(version());
  mocks.listVersions.mockResolvedValue([
    version({ created: 1 }),
    version({ id: 2, created: 2 }),
  ]);
  await act(async () => void (await hook.save("  Before the finale ")));
  expect(mocks.saveVersion).toHaveBeenCalledExactlyOnceWith("Before the finale");
  expect(hook.versions!.map(({ id }) => id)).toEqual([2, 1]);
  expect(hook).toMatchObject({
    notice: "Saved “Before the finale”.",
    working: null,
    failure: null,
  });
});

test("an invalid name never reaches storage", async () => {
  await mount();
  await act(async () => void (await hook.save(" ")));
  expect(mocks.saveVersion).not.toHaveBeenCalled();
  expect(hook.failure).toEqual({ at: "new", text: "Enter a name for the version." });
});

test("a double tap runs one change", async () => {
  await mount();
  let finish = nothing;
  mocks.saveVersion.mockReturnValue(new Promise<void>((done) => (finish = done)));
  let first!: Promise<boolean>;
  await act(async () => {
    first = hook.save("One");
    expect(await hook.save("Two")).toBe(false);
    expect(await hook.remove(version())).toBe(false);
  });
  expect(hook.working).toEqual({ at: "new", kind: "save" });
  await act(async () => {
    finish();
    expect(await first).toBe(true);
  });
  expect(mocks.saveVersion).toHaveBeenCalledTimes(1);
  expect(mocks.deleteVersion).not.toHaveBeenCalled();
  expect(hook.working).toBeNull();
});

test("failures stay with their version and allow another try", async () => {
  mocks.listVersions.mockResolvedValue([version()]);
  await mount();
  mocks.restoreVersion.mockRejectedValueOnce(Error("The version no longer exists."));
  await act(async () => void (await hook.restore(version())));
  expect(hook.failure).toEqual({ at: 1, text: "The version no longer exists." });
  expect(hook.working).toBeNull();
  mocks.deleteVersion.mockResolvedValue(undefined);
  mocks.listVersions.mockResolvedValue([]);
  await act(async () => void (await hook.remove(version())));
  expect(mocks.deleteVersion).toHaveBeenCalledExactlyOnceWith(1);
  expect(hook).toMatchObject({
    failure: null,
    versions: [],
    notice: "Deleted “Before the finale”.",
  });
});

test("a list that can't be read offers another try", async () => {
  mocks.listVersions.mockRejectedValueOnce(Error("blocked"));
  await mount();
  expect(hook).toMatchObject({ unread: true, versions: null });
  mocks.listVersions.mockResolvedValue([version()]);
  await act(async () => hook.refresh());
  expect(hook.unread).toBe(false);
  expect(hook.versions).toHaveLength(1);
});

test("a slow first list can't hide a version saved since", async () => {
  let answer: (rows: VersionInfo[]) => void = nothing;
  mocks.listVersions.mockReturnValueOnce(
    new Promise<VersionInfo[]>((done) => (answer = done)),
  );
  await mount();
  mocks.saveVersion.mockResolvedValue(version());
  mocks.listVersions.mockResolvedValue([version()]);
  await act(async () => void (await hook.save("Before the finale")));
  await act(async () => answer([]));
  expect(hook.versions).toHaveLength(1);
});

test("a failure after the dialog closed is still reported", async () => {
  await mount();
  let reject: (error: Error) => void = nothing;
  mocks.saveVersion.mockReturnValue(
    new Promise((_, fail) => (reject = fail)),
  );
  let saved!: Promise<boolean>;
  await act(async () => void (saved = hook.save("One")));
  act(() => root.unmount());
  reject(Error("No space left."));
  expect(await saved).toBe(false);
  expect(alert).toHaveBeenCalledExactlyOnceWith("No space left.");
});
