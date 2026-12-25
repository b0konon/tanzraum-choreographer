import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createLog, targetLabel } from "../src/touchLog";

const node = (name: string, attributes: Record<string, string> = {}) => ({
  nodeName: name,
  nodeType: 1,
  parentElement: null as unknown,
  getAttribute: (key: string) => attributes[key] ?? null,
  textContent: "Private name",
});
const event = (type: string, timeStamp: number, more = {}) =>
  ({
    type,
    timeStamp,
    cancelable: true,
    defaultPrevented: false,
    pointerId: 4,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    clientX: 10.4,
    clientY: 20,
    ...more,
  }) as unknown as Event;

test("elements are named by id and class, without their text", () => {
  const person = node("BUTTON", { class: "person flash" }),
    inner = { ...node("SPAN"), parentElement: person };
  const label = (n: unknown) => targetLabel(n as EventTarget);
  expect(label(node("DIV", { id: "timeline" }))).toBe("div#timeline");
  expect(label(inner)).toBe("button.person.flash>span");
  expect(label({ nodeName: "#document", nodeType: 9 })).toBe("document");
  expect(label(null)).toBe("window");
});

test("moves are counted in one row each, even when they alternate", () => {
  const log = createLog(),
    add = (e: Event) => log.add({ event: e, label: "div#floor" });
  add(event("pointerdown", 1000));
  for (const time of [1010, 1020, 1030]) {
    add(event("pointermove", time, { button: -1, clientX: time }));
    add({
      type: "touchmove",
      timeStamp: time,
      cancelable: true,
      defaultPrevented: true,
      touches: [{}],
      changedTouches: [{ identifier: 4, clientX: time, clientY: 20 }],
    } as unknown as Event);
  }
  add(event("pointercancel", 1040, { cancelable: false }));
  add(event("pointermove", 1050));
  const lines = log.lines();
  expect(lines).toHaveLength(5);
  expect(lines[0]).toBe(
    "0ms pointerdown [4] div#floor touch id=4 primary button=0 at 10,20 cancelable",
  );
  expect(lines[1]).toMatch(/^10-30ms pointermove \[4\] div#floor x3 .*1030,20/);
  expect(lines[2]).toMatch(/touchmove.* x3 down=1 .*prevented=3\/3$/);
  expect(lines[3]).toContain("pointercancel");
  expect(lines[3]).toContain("NOT-cancelable");
  log.clear();
  expect(log.lines()).toEqual([]);
});

test("loads only on request and never sends or changes anything", () => {
  expect(readFileSync("src/main.tsx", "utf8")).toMatch(
    /has\("touchlog"\)\)\s+void import\("\.\/touchLog"\)/,
  );
  const code = readFileSync("src/touchLog.ts", "utf8");
  expect(code).not.toMatch(
    /fetch\(|sendBeacon|XMLHttpRequest|localStorage|preventDefault\(|stopPropagation|^import/m,
  );
});
