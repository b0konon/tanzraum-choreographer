// Projects load this too, and their tests run without a browser.
export const deviceTheme: Pick<MediaQueryList, "matches" | "onchange"> =
  globalThis.matchMedia?.("(prefers-color-scheme: dark)") ?? {
    matches: false,
    onchange: null,
  };
export let preferredTheme: string | null = null;
try {
  preferredTheme = localStorage.getItem("tanzraum-theme");
} catch {}
if (globalThis.document?.documentElement)
  document.documentElement.dataset.theme =
    preferredTheme || (deviceTheme.matches ? "dark" : "light");
