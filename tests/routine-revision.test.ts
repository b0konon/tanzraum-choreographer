import { expect, test } from "vitest";
import { sample } from "../src/model";
import { routineRevision } from "../src/routineRevision";

test("revision ignores key order and rehearsal plans but follows choreography edits", () => {
  const data = sample();
  const original = routineRevision(data);
  expect(original).toMatch(/^Rev [A-F0-9]{8}$/);
  const { forms, ...rest } = data;
  expect(routineRevision({ forms, ...rest, plans: [] })).toBe(original);
  data.forms[0].duration += 1;
  expect(routineRevision(data)).not.toBe(original);
  data.forms[0].duration -= 1;
  data.counts = [{ id: "one", count: 1, time: 0, note: "Turn" }];
  expect(routineRevision(data)).not.toBe(original);
});
