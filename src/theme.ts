export const deviceTheme = matchMedia("(prefers-color-scheme: dark)");
export let preferredTheme: string | null = null;
try {
  preferredTheme = localStorage.getItem("tanzraum-theme");
} catch {}
document.documentElement.dataset.theme =
  preferredTheme || (deviceTheme.matches ? "dark" : "light");
