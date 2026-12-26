import { tr } from "./i18n";
import { useEffect, useRef } from "react";
import { create } from "zustand";
import { edit, get, historyStep, useEditor } from "./editor";
import { planGap } from "./fillGap";
import type { Routine } from "./model";
import { Button } from "./shared";
import { ExplainedButton } from "./SplitTools";
import "./delete.css";

type News = {
  kind: "deleted" | "restored" | "refused";
  name: string;
  effect?: string; // How the song's timing was kept.
  data: Routine; // It only applies until the next change.
};
export const useNews = create<{ news: News | null }>(() => ({ news: null }));
const dismiss = () => useNews.setState({ news: null });

const reasonFor = (count: number) =>
  count > 1 ? undefined : tr("Keep at least one formation.");
export const useDeleteReason = () =>
  useEditor((s) => reasonFor(s.data.forms.length));

/**
 * Deletes the selected formation. With a song, a neighbor fills the gap and the
 * playhead stays. Otherwise the next one, or a new last one, is selected.
 */
export function deleteFormation() {
  const { data, index, track } = get(),
    { forms } = data,
    { name } = forms[index],
    refused = reasonFor(forms.length) !== undefined,
    gap = track && !refused ? planGap(forms, index) : null;
  if (!refused)
    edit(
      (d, i) => {
        if (gap)
          Object.assign(d.forms[gap.index], {
            duration: gap.duration,
            travel: gap.travel,
          });
        d.forms.splice(i, 1);
      },
      gap ? "playhead" : index,
    );
  let effect;
  if (gap) {
    const filler = forms[gap.index].name,
      later = forms.length > Math.max(index, gap.index) + 1;
    effect = !later
      ? tr("“{0}” now lasts longer.", filler)
      : gap.short
        ? tr(
            "“{0}” now lasts one hour, the maximum, so later formations start earlier.",
            filler,
          )
        : tr(
            "“{0}” now lasts longer, so later formations stay in time.",
            filler,
          );
  }
  useNews.setState({
    news: {
      kind: refused ? "refused" : "deleted",
      name,
      effect,
      data: get().data,
    },
  });
}

export function DeleteButton({
  id,
  onDelete,
}: {
  id: string;
  onDelete?: () => void;
}) {
  const reason = useDeleteReason(),
    index = useEditor((s) => s.index),
    name = useEditor((s) => s.data.forms[s.index].name),
    label = tr("Delete formation {0}, {1}", index + 1, name);
  return (
    <ExplainedButton
      id={id}
      className="danger deleteFormation"
      symbol="trash-2"
      reason={reason}
      title={label}
      aria-label={label}
      onClick={() => {
        onDelete?.();
        deleteFormation();
      }}
    >
      <span className="brief">{tr("Delete")}</span>
      <span className="whole">
        {tr("Delete formation")}
        <em>{name}</em>
      </span>
    </ExplainedButton>
  );
}

/** Names what was just deleted and offers it back for a while. */
export function DeletedNotice() {
  const news = useNews((s) => s.news),
    data = useEditor((s) => s.data),
    shown = news?.data === data ? news : null;
  const box = useRef<HTMLDivElement>(null),
    leaving = useRef(false);
  useEffect(() => {
    if (!news) return;
    // Stays while someone is on one of its buttons.
    const timer = setInterval(() => {
      if (!box.current?.contains(document.activeElement)) dismiss();
    }, 10000);
    return () => clearInterval(timer);
  }, [news]);
  useEffect(() => {
    if (!leaving.current) return;
    leaving.current = false;
    // The buttons are gone, and neither the list nor the title always shows.
    [".card.selected", "#edit", "#more"]
      .map((selector) => document.querySelector<HTMLElement>(selector))
      .find((element) => element?.getClientRects().length)
      ?.focus({ preventScroll: true });
  }, [news]);
  return (
    <div
      ref={box}
      className={
        "deletedNotice" +
        (shown ? " shown" : "") +
        (shown?.kind === "deleted" && shown.effect ? " long" : "")
      }
    >
      <span role="status">
        {shown?.kind === "deleted" &&
          [tr("Deleted “{0}”.", shown.name), shown.effect]
            .filter(Boolean)
            .join(" ")}
        {shown?.kind === "restored" && tr("Restored.")}
        {shown?.kind === "refused" && reasonFor(1)}
      </span>
      {shown?.kind === "deleted" && (
        <>
          <Button
            id="undoDelete"
            symbol="undo-2"
            onClick={() => {
              leaving.current = true;
              historyStep();
              useNews.setState({
                news: { ...shown, kind: "restored", data: get().data },
              });
            }}
          >
            {tr("Undo")}
          </Button>
          <Button
            id="dismissDeleted"
            title={tr("Close")}
            aria-label={tr("Close")}
            symbol="x"
            onClick={() => {
              leaving.current = true;
              dismiss();
            }}
          />
        </>
      )}
    </div>
  );
}
