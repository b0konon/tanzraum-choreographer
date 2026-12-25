import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { guardForm, MusicFields } from "../src/Dialogs";
import { get, open, set } from "../src/editor";

const confirm = vi.fn();
beforeEach(() => {
  confirm.mockReset();
  vi.stubGlobal("confirm", confirm);
  vi.stubGlobal("alert", () => {});
});
afterEach(() => vi.unstubAllGlobals());

/** Finds a button in what a component returned. */
function button(tree: ReactNode, id: string): ReactElement<any> | undefined {
  if (Array.isArray(tree))
    return tree.map((node) => button(node, id)).find(Boolean);
  if (!tree || typeof tree !== "object" || !("props" in tree)) return;
  const element = tree as ReactElement<any>;
  return element.props.id === id
    ? element
    : button(element.props.children, id);
}
const track = new File(["beat"], "song.mp3", { type: "audio/mpeg" });

test("removing the track takes a second step that names it", () => {
  set({ track, panel: "music" });
  const ask = vi.fn(),
    fields = (asking: "remove" | null) =>
      MusicFields({ name: track.name, asking, ask });
  button(fields(null), "remove")!.props.onClick();
  expect(ask).toHaveBeenLastCalledWith("remove");
  expect(get().track).toBe(track);

  const warning = button(fields("remove"), "trackWarning")!;
  expect(warning.props.children.join("")).toBe(
    "Remove “song.mp3”? Undo can’t bring it back.",
  );
  button(fields("remove"), "keepTrack")!.props.onClick();
  expect(ask).toHaveBeenLastCalledWith(null);
  expect(get().track).toBe(track);

  button(fields("remove"), "confirmRemove")!.props.onClick();
  expect(get()).toMatchObject({ track: null, panel: null });
});

test("replacing the track opens the file picker only after a second step", () => {
  const ask = vi.fn(),
    click = vi.fn();
  vi.stubGlobal("document", { getElementById: () => ({ click }) });
  set({ track, panel: "music" });
  const fields = (asking: "replace" | null) =>
    MusicFields({ name: track.name, asking, ask });
  button(fields(null), "changeTrack")!.props.onClick();
  expect(ask).toHaveBeenLastCalledWith("replace");
  expect(click).not.toHaveBeenCalled();
  button(fields("replace"), "confirmReplace")!.props.onClick();
  expect(click).toHaveBeenCalledOnce();
  // The old track stays until a playable file is chosen.
  expect(get()).toMatchObject({ track, panel: null });
});

/** The guard only needs events, the form's values and showModal. */
function guarded() {
  vi.stubGlobal(
    "FormData",
    class {
      constructor(private form: { note: string }) {}
      *[Symbol.iterator]() {
        yield ["cue", this.form.note];
      }
    },
  );
  const dialog = Object.assign(new EventTarget(), { showModal: vi.fn() }),
    form = Object.assign(new EventTarget(), {
      note: "Saved note",
      closest: () => dialog,
    });
  open("edit");
  const release = guardForm(form as unknown as HTMLFormElement);
  function send(target: EventTarget, type: string, part = {}) {
    const event = new Event(type, { cancelable: true });
    for (const [key, value] of Object.entries(part))
      Object.defineProperty(event, key, { value });
    target.dispatchEvent(event);
    return event;
  }
  return {
    form,
    dialog,
    release,
    /** Whether a click gets through to the button. */
    click(id: string) {
      const closest = (selector: string) =>
        selector.split(", ").includes("#" + id) || null;
      return !send(form, "click", { target: { closest } }).cancelBubble;
    },
    escape: () => send(dialog, "keydown", { key: "Escape" }),
    send: (type: string) => send(dialog, type),
  };
}
const exits = ["close", "earlier", "later", "splitHere", "remove"];

test("an unchanged formation closes without a question", () => {
  const { click, escape } = guarded();
  for (const id of exits) expect(click(id)).toBe(true);
  escape();
  expect(get().panel).toBeNull();
  expect(confirm).not.toHaveBeenCalled();
});

test("unsaved formation notes stay unless discarding is confirmed", () => {
  const { form, dialog, click, escape, send } = guarded();
  form.note = "New note";
  confirm.mockReturnValue(false);
  for (const id of exits) expect(click(id)).toBe(false);
  expect(confirm).toHaveBeenCalledTimes(exits.length);
  expect(escape().defaultPrevented).toBe(true);
  expect(send("cancel").defaultPrevented).toBe(true);
  // Closed by the browser, the dialog comes back with the note.
  send("close");
  expect(dialog.showModal).toHaveBeenCalledOnce();
  expect(get().panel).toBe("edit");

  confirm.mockReturnValue(true);
  for (const id of exits) expect(click(id)).toBe(true);
  escape();
  expect(get().panel).toBeNull();
});

test("saving and stepping a time never ask", () => {
  const { form, click } = guarded();
  form.note = "New note";
  expect(click("submit")).toBe(true);
  expect(click("duration")).toBe(true);
  expect(confirm).not.toHaveBeenCalled();
});

test("the guard ends with the dialog", () => {
  const { form, release, escape } = guarded();
  form.note = "New note";
  release();
  escape();
  expect(confirm).not.toHaveBeenCalled();
});
