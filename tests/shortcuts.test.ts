import { expect, test } from "vitest";
import { historyShortcut } from "../src/shortcuts";

test("undo and redo accept either case on Ctrl and Command keyboards", () => {
  const action = (
    key: string,
    shiftKey = false,
    ctrlKey = true,
    metaKey = false,
  ) => historyShortcut({ key, shiftKey, ctrlKey, metaKey } as KeyboardEvent);
  expect(action("z")).toBe("undo");
  expect(action("Z", true)).toBe("redo");
  expect(action("Z", true, false, true)).toBe("redo");
  expect(action("y")).toBe("redo");
  expect(action("z", false, false)).toBeUndefined();
});
