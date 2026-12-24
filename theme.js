const deviceTheme = matchMedia("(prefers-color-scheme: dark)");
let preferredTheme;
try {
  preferredTheme = localStorage.getItem("tanzraum-theme");
} catch {}
document.documentElement.dataset.theme =
  preferredTheme || (deviceTheme.matches ? "dark" : "light");
