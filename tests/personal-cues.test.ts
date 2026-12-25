import { expect, test } from "vitest";
import { sample, type Routine, type StepCue } from "../src/model";
import { personalCues } from "../src/personalCues";

function cue(
  id: string,
  start: number,
  end: number,
  target: StepCue["target"] = "all",
): StepCue {
  return { id, text: id, start, end, target };
}

test("personal cues keep absolute times and source order for tied starts", () => {
  const data: Routine = {
    ...sample(),
    groups: [
      { id: "pair", name: "Pair", members: [2, 0] },
      { id: "others", name: "Others", members: [1, 2] },
    ],
    cues: [
      cue("own", 3, 6, { dancer: 0 }),
      cue("other", 2, 4, { dancer: 1 }),
      cue("pair", 3, 4, { group: "pair" }),
      cue("everyone", 1, 7),
      cue("others", 1, 5, { group: "others" }),
      cue("inside", 2.5, 2.7),
    ],
  };
  const before = structuredClone(data);
  const [own, , pair, everyone, , inside] = before.cues!;
  expect(personalCues(data, 0, 2, 5)).toEqual([everyone, inside, own, pair]);
  expect(data).toEqual(before);
});

test("only positive overlaps count on either side of a decimal boundary", () => {
  const left = cue("left", 0, 0.3);
  const right = cue("right", 0.3, 1);
  const across = cue("across", 0.29999, 0.5);
  const data = { ...sample(), cues: [left, right, across] };
  for (const boundary of [0.3, 0.1 + 0.2, 0.7 - 0.4]) {
    expect(personalCues(data, 0, 0, boundary)).toEqual([left, across]);
    expect(personalCues(data, 0, boundary, 1)).toEqual([across, right]);
    expect(personalCues(data, 0, boundary, boundary)).toEqual([]);
  }
});

test("optional cues and groups can be absent", () => {
  const data = { ...sample(), groups: undefined, cues: undefined };
  expect(personalCues(data, 0, 0, 1)).toEqual([]);
  const cues = [cue("missing", 0, 1, { group: "gone" })];
  expect(personalCues({ ...data, cues }, 0, 0, 1)).toEqual([]);
});
