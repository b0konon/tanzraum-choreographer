import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  fitMarkers,
  markerInitials,
  markerLook,
  type MarkerFit,
} from "./markerFit";
import type { Routine } from "./model";

type Floor = { width: number; height: number; font: string };

/** How wide each name is, in em. */
function nameWidths(names: string[], font: string) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.font = `600 100px ${font}`;
  return names.map((name) => ctx.measureText(name).width / 100);
}

/**
 * Fits the dancers to the floor the ref is on. Only the floor's size and the
 * routine itself count, so nothing changes during playback or a drag.
 */
export function useMarkers(
  { dancers, forms, stage }: Routine,
  view: keyof typeof markerLook,
) {
  const ref = useRef<HTMLDivElement>(null),
    [floor, measured] = useState<Floor>();
  useLayoutEffect(() => {
    const el = ref.current!,
      { fontFamily: font } = getComputedStyle(el);
    const measure = ({ width, height }: { width: number; height: number }) =>
      measured((old) =>
        !width || (old?.width === width && old.height === height)
          ? old
          : { width, height, font },
      );
    measure(el.getBoundingClientRect());
    const observer = new ResizeObserver(([entry]) =>
      measure(entry.contentRect),
    );
    observer.observe(el);
    // Names may have been measured before their font was there.
    let shown = true;
    void document.fonts.ready.then(
      () => shown && measured((old) => old && { ...old }),
    );
    return () => {
      shown = false;
      observer.disconnect();
    };
  }, []);
  const fit = useMemo(
    (): MarkerFit | undefined =>
      floor &&
      fitMarkers(
        { forms, stage },
        floor.width,
        markerLook[view](floor.width, floor.height, dancers.length),
        nameWidths(
          dancers.map(({ name }) => name),
          floor.font,
        ),
      ),
    [floor, forms, stage, dancers, view],
  );
  const hidden = !!fit && !fit.fonts;
  const initials = useMemo(
    () => markerInitials(dancers.map(({ name }) => name), hidden),
    [dancers, hidden],
  );
  return {
    ref,
    initials,
    className:
      (fit?.crowded ? " crowded" : "") + (hidden ? " nameless" : ""),
    style: fit && ({ "--marker": fit.size + "px" } as CSSProperties),
    /** Whether a dancer's name isn't there completely in this formation. */
    cut: (form: number, i: number) => hidden || !!fit?.cuts[form]?.[i],
    /** Makes a dancer's name fit in this formation. */
    name(form: number, i: number) {
      const type = fit?.fonts?.[i],
        room = fit?.cuts[form]?.[i];
      return {
        ...(type && { "--type": type + "px" }),
        ...(room && { "--room": room + "px" }),
      } as CSSProperties;
    },
  };
}
