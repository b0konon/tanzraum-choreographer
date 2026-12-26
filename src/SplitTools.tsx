import { tr } from "./i18n";
import { useEffect, useState, type ComponentProps } from "react";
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

/** Says why it can't be used when tapped, since touch has no tooltips. */
export function ExplainedButton({
  reason,
  title,
  onClick,
  ...props
}: ComponentProps<typeof Button> & { reason?: string }) {
  const [asked, ask] = useState(0);
  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => ask(0), 4000);
    return () => clearTimeout(timer);
  }, [asked]);
  return (
    <div className="split">
      <Button
        {...props}
        title={reason ?? title}
        aria-disabled={reason !== undefined}
        onClick={(e) => {
          if (reason !== undefined) ask(asked + 1);
          else {
            ask(0);
            onClick?.(e);
          }
        }}
      />
      <p role="status">{asked > 0 && reason && <span>{reason}</span>}</p>
    </div>
  );
}

export function SplitButton({
  id = "split",
  onSplit,
}: {
  id?: string;
  onSplit?: () => void;
}) {
  return (
    <ExplainedButton
      id={id}
      symbol="square-split-horizontal"
      reason={useReason()}
      title={tr("Split this formation at the playhead")}
      aria-label={tr("Split formation at playhead")}
      onClick={() => {
        splitAtPlayhead();
        onSplit?.();
      }}
    >
      <span className="brief">{tr("Split")}</span>
      <span className="whole">{tr("Split at playhead")}</span>
    </ExplainedButton>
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
      <p className="hint" id="splitInfo">
        {reason ??
          tr(
            "Splits the hold at {0}. Later formations keep their times.",
            time,
          )}
      </p>
    </div>
  );
}
