import { tr } from "./i18n";
import { colors, type Point, type Routine } from "./model";

const beat = 0.5, // 120 beats per minute
  form = 16 * beat; // Two eight-counts each.

/**
 * What a new library starts with. Small enough to understand at a glance, and
 * it uses each feature once. There is no music, for lack of rights to any.
 */
export function example(): Routine {
  const places: Point[][] = [
    // Mia, Leo, Zoe, Finn, Ava, Noah
    [
      [38, 72],
      [62, 72],
      [26, 48],
      [74, 48],
      [40, 26],
      [60, 26],
    ],
    [
      [22, 66],
      [78, 66],
      [36, 42],
      [64, 42],
      [50, 66],
      [50, 24],
    ],
    [
      [26, 66],
      [74, 66],
      [26, 36],
      [74, 36],
      [50, 22],
      [50, 80],
    ],
    [
      [28.4, 50],
      [71.6, 50],
      [14, 50],
      [86, 50],
      [57.2, 50],
      [42.8, 50],
    ],
    [
      [36, 56],
      [64, 56],
      [22, 34],
      [78, 34],
      [60, 78],
      [40, 78],
    ],
  ];
  return {
    example: true,
    title: tr("Example: First Light"),
    stage: { width: 10, depth: 7, speed: 2, spacing: 0.8 },
    dancers: ["Mia", "Leo", "Zoe", "Finn", "Ava", "Noah"].map((name, i) => ({
      name,
      color: colors[Math.floor(i / 2)],
    })),
    groups: [{ id: "duo", name: tr("Duo"), members: [4, 5] }],
    forms: [
      {
        name: tr("Opening"),
        note: tr("Everyone faces the audience. Hold the first eight counts."),
        // Ava leads the way. Noah closes the gap behind.
        timings: [null, null, null, null, [0, 0.75], [0.35, 1]],
      },
      {
        name: tr("Arrow"),
        note: tr(
          "Ava dances in front. Then Ava and Noah circle around each other.",
        ),
        // Ava and Noah trade places and would collide on straight paths.
        controls: [null, null, null, null, [68, 44], [32, 52]],
      },
      {
        name: tr("Circle"),
        note: tr("Turn inward and look at each other."),
      },
      {
        name: tr("Line"),
        note: tr("Shoulder to shoulder. Wait for each other."),
      },
      {
        name: tr("Final pose"),
        note: tr("Hold until everyone is still."),
      },
    ].map((details, i, all) => ({
      ...details,
      points: places[i],
      duration: form,
      travel: i < all.length - 1 ? 8 * beat : 0,
    })) as Routine["forms"],
    markers: [
      { id: "intro", name: tr("Intro"), start: 0, end: form },
      { id: "verse", name: tr("Verse"), start: form, end: 3 * form },
      { id: "chorus", name: tr("Chorus"), start: 3 * form, end: 5 * form },
    ],
    counts: Array.from({ length: 80 }, (_, i) => ({
      id: "count-" + i,
      time: i * beat,
      count: (i % 8) + 1,
    })),
    cues: [
      {
        id: "breathe",
        text: tr("Breathe in and lift your arms"),
        start: 2,
        end: 4,
        target: "all",
      },
      {
        id: "ava",
        text: tr("Walk to the front"),
        start: 4,
        end: 7,
        target: { dancer: 4 },
      },
      {
        id: "clap",
        text: tr("Clap on 5 and 7"),
        start: 10,
        end: 12,
        target: "all",
      },
      {
        id: "duo",
        text: tr("Half turn"),
        start: 18,
        end: 20,
        target: { group: "duo" },
      },
      {
        id: "wave",
        text: tr("Arm wave from left to right"),
        start: 24,
        end: 28,
        target: "all",
      },
    ],
  };
}
