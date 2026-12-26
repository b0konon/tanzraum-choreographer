import type { PointerEvent } from "react";

/**
 * Whether the element listening is the one that lost pointer capture. A finger
 * is first captured by whatever it touched, so taking over the capture can make
 * that child lose it. The event bubbles, but the gesture is still going.
 */
export const lostOwnCapture = (
  e: Pick<PointerEvent, "target" | "currentTarget">,
) => e.target === e.currentTarget;

/** A pointer that went down, as a gesture remembers it. */
export type Press = { id: number; type: string; since: number };
export const pressOf = (
  e: Pick<PointerEvent, "pointerId" | "pointerType" | "timeStamp">,
): Press => ({ id: e.pointerId, type: e.pointerType, since: e.timeStamp });

// When the last finger or pencil left the screen, by the touch events.
let lifted = -Infinity;
if (typeof window !== "undefined") {
  const lift = (e: TouchEvent) => {
    if (!e.touches.length) lifted = e.timeStamp;
  };
  for (const type of ["touchend", "touchcancel"] as const)
    window.addEventListener?.(type, lift, { capture: true, passive: true });
}

/**
 * Whether a new press takes the place of an older one. WebKit can drop a touch
 * without any pointerup or pointercancel, and a gesture still waiting for it
 * would block every later one.
 */
export function replaces(
  e: Pick<PointerEvent, "pointerId" | "pointerType" | "isPrimary">,
  old: Press,
) {
  if (e.pointerId === old.id) return true;
  if (old.type !== "mouse" && old.since < lifted) return true;
  // A palm comes down before or after the pencil it belongs to.
  if (old.type === "pen" && e.pointerType === "touch") return false;
  // Only the first of several fingers is primary, so no other one is down.
  return e.isPrimary;
}

/**
 * The dancer a press on a marker is meant for. Markers can be touched beyond
 * their edge, so in a crowd the one on top isn't always the nearest one.
 */
export function nearestDancer(
  { clientX, clientY }: Pick<PointerEvent, "clientX" | "clientY">,
  target: HTMLElement,
) {
  const markers =
    target.parentElement?.querySelectorAll<HTMLElement>(
      ":scope > button[data-index]",
    ) ?? [];
  let nearest = target,
    least = Infinity;
  for (const marker of markers) {
    const r = marker.getBoundingClientRect(),
      away = Math.hypot(
        clientX - r.x - r.width / 2,
        clientY - r.y - r.height / 2,
      );
    if (away < least) [nearest, least] = [marker, away];
  }
  return Number(nearest.dataset.index);
}

/**
 * Follows a pointer beyond the element. Browsers throw if they already let go
 * of it. Without capture the gesture still works while over the element.
 */
export function capture(el: Element, id: number) {
  try {
    el.setPointerCapture(id);
  } catch (error) {
    console.warn("Pointer capture unavailable", error);
  }
}

/**
 * A ref that keeps the browser's own gestures (scrolling, back swipes, text
 * selection, zoom) off touches that start on matching parts of an element, or
 * anywhere on it. iOS decides on touchstart, and React listens passively. The
 * touch then makes no click and moves no focus, so only use this where pointer
 * events do all the work.
 */
export const guardTouches = (selector?: string) => (el: HTMLElement | null) => {
  if (!el) return;
  function guard(e: TouchEvent) {
    if (!e.cancelable || (selector && !(e.target as Element).closest(selector)))
      return;
    e.preventDefault();
    // The keyboard would otherwise stay open over the stage.
    const field = document.activeElement;
    if (e.type === "touchstart" && field?.matches("input, textarea, select"))
      (field as HTMLElement).blur();
  }
  el.addEventListener("touchstart", guard, { passive: false });
  el.addEventListener("touchmove", guard, { passive: false });
  return () => {
    el.removeEventListener("touchstart", guard);
    el.removeEventListener("touchmove", guard);
  };
};
export const guardDrag = guardTouches();
