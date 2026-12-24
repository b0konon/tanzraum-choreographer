import {
  inspectMove,
  matchPositions,
  recommend,
  stageSettings,
} from "../src/formations";
import { test } from "vitest";
import type { Point } from "../src/model";
test("geometry and matching across cast sizes", () => {
  const assert = (ok: unknown, message: string) => {
    if (!ok) throw Error(message);
  };
  const limits = { width: 10, depth: 10, speed: 2, spacing: 0.8 };
  const check = (a: Point[], b: Point[] | null, t: number) =>
    inspectMove(a, b, t, limits).issues;
  const left: Point[] = [
      [0, 50],
      [100, 50],
    ],
    right: Point[] = [
      [100, 50],
      [0, 50],
    ];
  const collision = check(left, right, 6);
  assert(
    collision.length === 1 &&
      collision[0].kind === "collision" &&
      collision[0].t === 0.5,
    "Head-on crossing",
  );
  assert(
    !check(
      [
        [0, 50],
        [50, 40],
      ],
      [
        [100, 50],
        [50, 100],
      ],
      6,
    ).length,
    "Different passing times",
  );
  assert(
    check(
      [
        [0, 0],
        [0, 5],
      ],
      null,
      0,
    )[0].kind === "spacing",
    "Static spacing",
  );
  assert(check([[0, 0]], [[20, 0]], 1).length === 0, "Exactly at limit");
  assert(check([[0, 0]], [[30, 0]], 1)[0].kind === "speed", "Too fast");
  assert(check([[0, 0]], [[1, 0]], 0)[0].kind === "speed", "No travel time");
  assert(!check([[0, 0]], [[0, 0]], 0).length, "Stationary");
  assert(
    JSON.stringify(matchPositions(left, right, limits)) ===
      JSON.stringify(left),
    "Avoid needless swaps",
  );
  assert(
    stageSettings({ stage: { width: -1 } }).width === 10,
    "Invalid settings fallback",
  );
  for (const n of [1, 2, 3, 4, 5, 7, 8, 11, 32, 60]) {
    const points = Array.from({ length: n }, (_, i): Point => [
      (i * 100) / n,
      50,
    ]);
    const options = recommend({ points, travel: 3 }, limits);
    assert(options.length > 1, "Alternatives");
    for (const candidate of options) {
      assert(
        candidate.points.length === n &&
          new Set(candidate.points.map(String)).size === n,
        "Distinct positions " + candidate.name + " " + n,
      );
      assert(
        candidate.points.flat().every((v) => v >= 0 && v <= 100),
        "Stage bounds",
      );
    }
    assert(
      options.every((c, i) => !i || c.warnings >= options[i - 1].warnings),
      "Warning ranking",
    );
  }
});
