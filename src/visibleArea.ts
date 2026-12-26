type Area = { height: number; offsetTop: number; scale: number };

/** How much the on-screen keyboard covers, and how far the page has moved up
    behind it. Nothing without one, or while someone has zoomed in. */
export function covered(page: number, { height, offsetTop, scale }: Area) {
  const missing = page - height;
  // Browser bars and rounding are smaller than any keyboard.
  return missing < 120 || Math.abs(scale - 1) > 0.01
    ? { top: 0, bottom: 0 }
    : { top: offsetTop, bottom: Math.max(0, missing - offsetTop) };
}

/** Keeps dialogs above the keyboard. An iPad lays it over the page and leaves
    the page's own size, and so every CSS unit, as it was. */
export function followKeyboard() {
  const view = window.visualViewport;
  if (!view) return;
  let last = "";
  const update = () => {
    const root = document.documentElement,
      { top, bottom } = covered(root.clientHeight, view),
      now = top + " " + bottom;
    if (now === last) return;
    last = now;
    root.style.setProperty("--view-top", top + "px");
    root.style.setProperty("--view-bottom", bottom + "px");
    // The dialog has a new size, so its field may be out of view.
    const field = document.activeElement;
    if (bottom && field?.closest("dialog"))
      requestAnimationFrame(() => field.scrollIntoView({ block: "nearest" }));
  };
  view.addEventListener("resize", update);
  view.addEventListener("scroll", update);
}
