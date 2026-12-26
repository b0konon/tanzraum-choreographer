import type { ReactNode } from "react";
import { showCounts } from "./CountControls";
import { showCues } from "./CueControls";
import { useEditor } from "./editor";
import { tr } from "./i18n";
import { showMarkers } from "./MarkerControls";
import { Button } from "./shared";
import { ToolMenu } from "./ToolMenu";
import "./song-marks.css";

/**
 * Everything that is marked at a time in the song, in one menu. Where there is
 * no room for the menus beside it, `more` adds what they hold.
 */
export function SongMarks({
  more,
  speed = 1,
}: {
  more?: (close: () => void) => ReactNode;
  speed?: number; // The button shows it if it isn't the usual one.
}) {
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
    <ToolMenu
      id="songMarks"
      up
      className={more && speed !== 1 ? "changed" : ""}
      symbol={!more ? "bookmark" : speed === 1 ? "ellipsis" : undefined}
      label={!more ? tr("Song marks") : speed === 1 ? "" : speed + "×"}
      title={
        more
          ? tr("Song marks, timing and speed")
          : tr("Song marks: sections, cues and counts")
      }
      status={more && speed !== 1 ? speed + "×" : undefined}
    >
      {(close) => (
        <>
          {entries.map(({ id, symbol, name, hint, count, show }) => (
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
          ))}
          {more?.(close)}
        </>
      )}
    </ToolMenu>
  );
}
