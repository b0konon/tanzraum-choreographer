import { create } from "zustand";
import { tr } from "./i18n";
import { deviceTheme, preferredTheme } from "./theme";
import { ToolToggle } from "./ToolMenu";

const useDark = create<{ choice: string | null; device: boolean }>(() => ({
  choice: preferredTheme,
  device: deviceTheme.matches,
}));
const isDark = ({ choice, device }: ReturnType<typeof useDark.getState>) =>
  choice ? choice === "dark" : device;
useDark.subscribe((state) => {
  document.documentElement.dataset.theme = isDark(state) ? "dark" : "light";
});
// The device can change at any time, not just while the toggle shows.
deviceTheme.onchange = (e) => useDark.setState({ device: e.matches });

export function ThemeToggle() {
  const dark = useDark(isDark);
  return (
    <ToolToggle
      id="theme"
      symbol={dark ? "moon" : "sun"}
      on={dark}
      onClick={() => {
        const choice = dark ? "light" : "dark";
        useDark.setState({ choice });
        try {
          localStorage.setItem("tanzraum-theme", choice);
        } catch {}
      }}
    >
      {tr("Dark mode")}
    </ToolToggle>
  );
}
