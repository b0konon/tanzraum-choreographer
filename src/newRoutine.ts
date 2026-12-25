import { tr } from "./i18n";
import { colors, line, type Point, type Routine } from "./model";

/** Centered rows of up to eight dancers in roster order, from backstage to the audience. */
export function openingPoints(count: number) {
  const rows = Math.ceil(count / 8),
    gap = Math.min(25, 92 / rows),
    points: Point[] = [];
  for (let row = 0; row < rows; row++)
    points.push(
      ...line(Math.min(8, count - row * 8), 50 + (row - (rows - 1) / 2) * gap),
    );
  return points;
}
/** Where a dancer who joins a routine as number `i` first stands. */
export const joiningPoint = (i: number): Point => [
  5 + (i % 8) * 12,
  95 - (Math.floor(i / 8) % 5) * 19,
];
export const numberedDancers = (count: number): Routine["dancers"] =>
  Array.from({ length: count }, (_, i) => ({
    name: String(i + 1),
    color: colors[i % colors.length],
  }));
/** Copies the roster, so a routine never shares dancers with a saved crew. */
export function newRoutine({
  title,
  stage,
  dancers,
}: Pick<Routine, "title" | "stage" | "dancers">): Routine {
  return {
    title,
    stage,
    dancers: dancers.map(({ name, color }) => ({ name, color })),
    forms: [
      {
        name: tr("Opening"),
        duration: 8,
        travel: 3,
        note: "",
        points: openingPoints(dancers.length),
      },
    ],
  };
}
