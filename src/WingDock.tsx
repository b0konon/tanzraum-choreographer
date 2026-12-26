import { tr } from "./i18n";
import { inkOn } from "./contrast";
import { Button, Icon } from "./shared";
import { facingLabels } from "./SelectionTools";
import { staysOff } from "./selection";
import type { Formation, Routine } from "./model";
import "./wings.css";

// The facing pointer and padlock look the same on stage and in a wing.
export function MarkerBadges({ form, i }: { form: Formation; i: number }) {
  const facing = form.facing?.[i];
  return (
    <>
      {facing != null && (
        <i
          aria-hidden="true"
          className="facing"
          style={{ transform: `rotate(${facing}deg)` }}
        />
      )}
      {form.locked?.[i] && (
        <svg
          className="positionLock"
          style={facing === 45 ? { left: -6, right: "auto" } : undefined}
          aria-hidden="true"
          viewBox="0 0 16 16"
        >
          <path
            d="M5 7V5a3 3 0 0 1 6 0v2"
            fill="none"
            stroke="white"
            strokeWidth="2"
          />
          <rect x="3" y="7" width="10" height="7" rx="1.5" fill="white" />
        </svg>
      )}
    </>
  );
}

// Lists the dancers waiting in one wing. Markers there would overlap whenever
// two dancers wait at the same depth, and sit off screen on a phone.
export function WingDock({
  side,
  form,
  next,
  dancers,
  entered,
  chosen,
  disabled,
  onPick,
  onPickAll,
}: {
  side: "left" | "right";
  form: Formation;
  next?: Formation;
  dancers: Routine["dancers"];
  entered: (i: number) => boolean; // Their move has started.
  chosen?: number[];
  disabled: boolean;
  onPick: (ids: number[]) => void;
  onPickAll?: (ids: number[]) => void;
}) {
  const ids = dancers.flatMap((_, i) => (form.wings?.[i] === side ? [i] : []));
  // Upstage first, matching the order from the top of the floor.
  ids.sort((a, b) => form.points[a][1] - form.points[b][1]);
  const name = side === "left" ? tr("Left wing") : tr("Right wing");
  return (
    <div
      className={"wingDock " + side}
      role="group"
      aria-label={name}
      inert={disabled}
    >
      <Button
        className="wingName"
        disabled={!ids.length || !onPickAll}
        title={tr("Select everyone in the") + " " + name.toLowerCase()}
        aria-label={tr("{0}, {1} waiting. Select all.", name, ids.length)}
        onClick={() => onPickAll?.(ids)}
      >
        <Icon
          name={side === "left" ? "arrow-left-to-line" : "arrow-right-to-line"}
        />
        <span>{side === "left" ? tr("Left") : tr("Right")}</span>
        <b>{ids.length}</b>
      </Button>
      <div className="waiting">
        {ids.map((i) => {
          const entering = entered(i) && !staysOff(form, next, i);
          const facing = form.facing?.[i];
          return (
            <Button
              key={i}
              className={"wingDancer" + (entering ? " entering" : "")}
              aria-pressed={chosen?.includes(i)}
              aria-label={
                tr(
                  "{0}, {1} the {2}",
                  dancers[i].name,
                  entering ? tr("entering from") : tr("waiting in"),
                  name.toLowerCase(),
                ) +
                (form.locked?.[i] ? tr(", position locked") : "") +
                (facing == null
                  ? ""
                  : tr(", facing") + " " + facingLabels[facing])
              }
              onClick={() => onPick([i])}
            >
              <span
                className="wingMarker"
                style={{
                  backgroundColor: dancers[i].color,
                  color: inkOn(dancers[i].color),
                }}
              >
                <MarkerBadges form={form} i={i} />
                {dancers[i].name[0]}
              </span>
              <span className="wingDancerName">{dancers[i].name}</span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
