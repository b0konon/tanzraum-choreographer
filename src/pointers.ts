import type { PointerEvent } from "react";

/**
 * Whether the element listening is the one that lost pointer capture. A finger
 * is first captured by whatever it touched, so taking over the capture can make
 * that child lose it. The event bubbles, but the gesture is still going.
 */
export const lostOwnCapture = (
  e: Pick<PointerEvent, "target" | "currentTarget">,
) => e.target === e.currentTarget;
