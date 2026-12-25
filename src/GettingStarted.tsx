import { useEffect, useMemo, useRef } from "react";
import { get, open, select, set, useEditor } from "./editor";
import {
  basicsDone,
  setGuide,
  steps,
  upcoming,
  useGuide,
  useGuided,
  type StepId,
} from "./guide";
import { tr } from "./i18n";
import { Button, Icon } from "./shared";
import "./guide.css";

const nameOf = (id: StepId) =>
  ({
    music: tr("Music"),
    names: tr("Names"),
    places: tr("Opening positions"),
    next: tr("Next formation"),
    rehearse: tr("Rehearse"),
  })[id];
function advice(id: StepId, formations: number): [string, string] {
  switch (id) {
    case "music":
      return [
        tr("Import your music"),
        tr("Tap here and choose a song. It can wait, too."),
      ];
    case "names":
      return [tr("Name your dancers"), tr("Tap here and enter who dances.")];
    case "places":
      return [
        tr("Set the opening positions"),
        tr("Drag everyone to where they start."),
      ];
    case "next":
      return formations > 1
        ? [
            tr("Set the new positions"),
            tr("Drag everyone to where they go next."),
          ]
        : [
            tr("Add the next formation"),
            tr("Tap here, then drag everyone to their new places."),
          ];
    case "rehearse":
      return [tr("Rehearse your routine"), tr("Tap here, then press play.")];
  }
}

/** Points out the dancers and puts the keyboard on the first one. */
function showDancers() {
  // The same highlight only runs again after it was gone.
  set({ highlight: [] });
  requestAnimationFrame(() => {
    set({ highlight: get().data.dancers.map((_, i) => i) });
    document
      .querySelector<HTMLElement>("#people .person")
      ?.focus({ preventScroll: true });
  });
}
function begin(id: StepId, rehearse: () => void) {
  if (id === "music") document.getElementById("music")?.click();
  if (id === "names") open("names");
  if (id === "places") {
    select(0);
    showDancers();
  }
  if (id === "next") {
    if (get().data.forms.length === 1) return open("add");
    if (get().index === 0) select(1);
    showDancers();
  }
  if (id === "rehearse") rehearse();
}

/** Shows where sections, cues and counts are. */
function pointOut() {
  setGuide({ pointed: true });
  const sections = document.getElementById("markers");
  // Smaller screens have one button for all of them. Its dialog explains them.
  if (!document.getElementById("counts")?.offsetParent)
    return sections?.click();
  sections?.focus();
  const tools = sections?.parentElement;
  tools?.classList.add("pointedOut");
  setTimeout(() => tools?.classList.remove("pointedOut"), 4000);
}

/**
 * Leads through a first routine. It sits in the page's flow under the header,
 * so it covers neither the stage nor the timeline.
 */
export function GettingStarted({
  onRehearse,
}: {
  onRehearse: (from: HTMLButtonElement) => void;
}) {
  return useGuided() ? <Guide onRehearse={onRehearse} /> : null;
}
function Guide({
  onRehearse,
}: {
  onRehearse: (from: HTMLButtonElement) => void;
}) {
  const data = useEditor((s) => s.data),
    music = useEditor((s) => !!s.track),
    dialog = useEditor((s) => s.panel !== null),
    { small, rehearsed, pointed } = useGuide(),
    main = useRef<HTMLButtonElement>(null),
    list = useRef<HTMLOListElement>(null),
    wasOpen = useRef(false);
  const all = useMemo(
      () => steps(data, music, rehearsed),
      [data, music, rehearsed],
    ),
    done = all.filter((step) => step.done).length,
    step = upcoming(all),
    tip = !pointed && basicsDone(all),
    current = tip ? undefined : step?.id,
    listed = !data.example && !!current;
  useEffect(() => {
    // A dialog that leads somewhere new can't return the focus.
    if (wasOpen.current && !dialog && document.activeElement === document.body)
      main.current?.focus({ preventScroll: true });
    wasOpen.current = dialog;
  }, [dialog]);
  useEffect(() => {
    const strip = list.current,
      item = strip?.querySelector<HTMLElement>("[aria-current]");
    if (strip && item)
      strip.scrollLeft =
        item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2;
  }, [current, small]);

  const [title, text] = data.example
    ? [
        tr("This is an example"),
        tr("Press play, try anything out, then start your own."),
      ]
    : tip
      ? [
          tr("Well done!"),
          tr("Next up: sections, cues and counts for the details."),
        ]
      : step
        ? advice(step.id, data.forms.length)
        : [
            tr("All steps done"),
            tr("Have fun rehearsing! Export makes a backup."),
          ];
  const words = (
    <span>
      <b>{title}</b>
      <em>{text}</em>
    </span>
  );
  const label = data.example ? tr("Example") : tr("Getting started");
  return (
    <div className="guide" role="region" aria-label={label}>
      <div className="guideNow">
        {!data.example && (
          <i
            className="guideCount"
            role="img"
            aria-label={tr("{0} of {1} steps done", done, all.length)}
          >
            {done}/{all.length}
          </i>
        )}
        {data.example || tip ? (
          <>
            <div className="guideText">{words}</div>
            <Button
              id="guideNext"
              ref={main}
              className="guideAction"
              onClick={data.example ? () => open("newProject") : pointOut}
            >
              {data.example ? tr("Start my own") : tr("Show me")}
            </Button>
          </>
        ) : step ? (
          <Button
            id="guideNext"
            ref={main}
            className="guideText"
            onClick={(e) => {
              const from = e.currentTarget;
              begin(step.id, () => onRehearse(from));
            }}
          >
            {words}
            <Icon name="chevron-right" />
          </Button>
        ) : (
          <div className="guideText">{words}</div>
        )}
        {listed && (
          <Button
            id="guideSteps"
            className={small ? "" : "open"}
            title={small ? tr("Show all steps") : tr("Hide the steps")}
            aria-label={tr("All steps")}
            aria-expanded={!small}
            symbol="chevron-down"
            onClick={() => setGuide({ small: !small })}
          />
        )}
        <Button
          id="guideClose"
          title={tr("Close. You can reopen it under Projects.")}
          aria-label={tr("Close. You can reopen it under Projects.")}
          symbol="x"
          onClick={() => {
            setGuide({ shown: false });
            document.getElementById("project")?.focus();
          }}
        />
      </div>
      {listed && !small && (
        <ol className="guideSteps" ref={list}>
          {all.map(({ id, done }) => (
            <li key={id}>
              <Button
                data-step={id}
                className={done ? "done" : ""}
                aria-current={id === current ? "step" : undefined}
                aria-label={nameOf(id) + (done ? ", " + tr("done") : "")}
                symbol={done ? "circle-check" : "circle"}
                onClick={(e) => {
                  const from = e.currentTarget;
                  begin(id, () => onRehearse(from));
                }}
              >
                <span>{nameOf(id)}</span>
              </Button>
            </li>
          ))}
        </ol>
      )}
      <span className="stageAnnouncement" role="status">
        {!data.example &&
          tr("{0} of {1} steps done", done, all.length) + ". " + title}
      </span>
    </div>
  );
}
