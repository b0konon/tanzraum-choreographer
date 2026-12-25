import { CountControls, showCounts } from "./CountControls";
import { CueControls, showCues } from "./CueControls";
import { useEditor } from "./editor";
import { tr } from "./i18n";
import { MarkerControls, showMarkers } from "./MarkerControls";
import { Button } from "./shared";
import { ToolMenu } from "./ToolMenu";
import "./song-marks.css";

/** Everything that is marked at a time in the song, in one menu. */
export function SongMarks() {
  const markers = useEditor((s) => s.data.markers?.length ?? 0),
    cues = useEditor((s) => s.data.cues?.length ?? 0),
    counts = useEditor((s) => s.data.counts?.length ?? 0);
  const entries = [
    {
      id: "markers",
      symbol: "bookmark",
      name: tr("Sections and bookmarks"),
      hint: tr("Name the parts of the song"),
      count: markers,
      show: showMarkers,
    },
    {
      id: "cues",
      symbol: "message-square",
      name: tr("Step cues"),
      hint: tr("Short instructions, such as “Arms up”"),
      count: cues,
      show: showCues,
    },
    {
      id: "counts",
      symbol: "list-ordered",
      name: tr("Counts"),
      hint: tr("The numbers 1 to 8 you dance to"),
      count: counts,
      show: showCounts,
    },
  ] as const;
  return (
    <>
      <ToolMenu
        id="songMarks"
        up
        symbol="bookmark"
        label={tr("Song marks")}
        title={tr("Song marks: sections, cues and counts")}
      >
        {(close) =>
          entries.map(({ id, symbol, name, hint, count, show }) => (
            <Button
              key={id}
              id={id}
              symbol={symbol}
              aria-haspopup="dialog"
              onClick={() => {
                close();
                show(true);
              }}
            >
              <span>
                {name}
                <em>{hint}</em>
              </span>
              <small>{count}</small>
            </Button>
          ))
        }
      </ToolMenu>
      <MarkerControls />
      <CueControls />
      <CountControls />
    </>
  );
}
