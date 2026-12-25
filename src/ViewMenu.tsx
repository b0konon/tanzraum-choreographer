import { set, useEditor } from "./editor";
import { withGhosts, type GhostMode, type GhostSide } from "./ghosts";
import { tr } from "./i18n";
import { ToolMenu, ToolToggle } from "./ToolMenu";

/** Everything that only changes how the stage looks or where dancers snap. */
export function ViewMenu({
  step,
  grid,
  onGrid,
  snap,
  onSnap,
  ghosts,
  onGhosts,
}: {
  step: number;
  grid: boolean;
  onGrid: (shown: boolean) => void;
  snap: boolean;
  onSnap: (on: boolean) => void;
  ghosts: GhostMode;
  onGhosts: (mode: GhostMode) => void;
}) {
  const paths = useEditor((s) => s.paths);
  const shows = (side: GhostSide) => ghosts === "both" || ghosts === side;
  const names = {
    snap: tr("Snap dancers to grid"),
    previous: tr("Ghosts of previous formation"),
    next: tr("Ghosts of next formation"),
    paths: tr("Paths to next formation"),
  };
  // What differs from how the stage starts out.
  const changes = [
    !grid && tr("Grid hidden"),
    snap && names.snap,
    shows("previous") && names.previous,
    shows("next") && names.next,
    paths && names.paths,
  ].filter((change) => change !== false);
  const ghost = (side: GhostSide) => (
    <ToolToggle
      id={side === "previous" ? "ghostPrevious" : "ghostNext"}
      symbol="ghost"
      on={shows(side)}
      onClick={() => onGhosts(withGhosts(ghosts, side, !shows(side)))}
    >
      {names[side]}
    </ToolToggle>
  );
  return (
    <ToolMenu
      id="view"
      symbol="eye"
      label={tr("View")}
      status={changes.join(", ") || undefined}
      active={changes.length > 0}
    >
      <ToolToggle
        id="grid"
        symbol="grid-3x3"
        on={grid}
        onClick={() => onGrid(!grid)}
      >
        {tr("Grid")}
        <em>{tr("Squares of {0} m", step)}</em>
      </ToolToggle>
      <ToolToggle
        id="snap"
        symbol="magnet"
        on={snap}
        onClick={() => onSnap(!snap)}
      >
        {names.snap}
      </ToolToggle>
      {ghost("previous")}
      {ghost("next")}
      <ToolToggle
        id="showPaths"
        symbol="route"
        on={paths}
        onClick={() => set({ paths: !paths })}
      >
        {names.paths}
      </ToolToggle>
    </ToolMenu>
  );
}
