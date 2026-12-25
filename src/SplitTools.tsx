import { tr } from "./i18n";
import { useEffect, useState } from "react";
import { edit, fineClock, get, useEditor } from "./editor";
import { Button } from "./shared";
import { planSplit, splitFormation } from "./split";
import "./split.css";

const useReason = () =>
  useEditor((s) => planSplit(s.data.forms, s.index, s.time).reason);

export function splitAtPlayhead() {
  const { data, index, time } = get();
  // Playback may have reached a transition since the button was drawn.
  if (planSplit(data.forms, index, time).reason !== undefined) return;
  edit((d, i) => splitFormation(d, i, time), "playhead");
}

export function SplitButton({ onSplit }: { onSplit?: () => void } = {}) {
  const reason = useReason();
  const [asked, ask] = useState(0);
  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => ask(0), 4000);
    return () => clearTimeout(timer);
  }, [asked]);
  return (
    <div className="split">
      {/* Stays tappable to explain itself, since touch screens have no tooltips. */}
      <Button
        id="split"
        symbol="square-split-horizontal"
        title={reason ?? tr("Split this formation at the playhead")}
        aria-label={tr("Split formation at playhead")}
        aria-disabled={reason !== undefined}
        onClick={() => {
          if (reason !== undefined) ask(asked + 1);
          else {
            ask(0);
            onSplit?.();
            splitAtPlayhead();
          }
        }}
      >
        <span>
          {tr("Split")}
          <i>{" " + tr("at playhead")}</i>
        </span>
      </Button>
      <p role="status">{asked > 0 && reason && <span>{reason}</span>}</p>
    </div>
  );
}

export function SplitField() {
  const reason = useReason(),
    time = useEditor((s) => fineClock(s.time, 2));
  return (
    <div className="splitField">
      <Button
        id="splitHere"
        symbol="square-split-horizontal"
        disabled={reason !== undefined}
        aria-describedby="splitInfo"
        onClick={splitAtPlayhead}
      >
        {tr("Split at playhead")}
      </Button>
      <div className="hint" id="splitInfo">
        {reason ??
          tr(
            "Splits the hold at {0}. Later formations keep their times.",
            time,
          )}
      </div>
    </div>
  );
}
