import { create } from "zustand";
import { tr } from "./i18n";
import { Button } from "./shared";
import { deviceTheme, preferredTheme } from "./theme";
import { Segments } from "./ToolMenu";

const useTheme = create<{ choice: string | null; device: boolean }>(() => ({
  choice: preferredTheme,
  device: deviceTheme.matches,
}));
useTheme.subscribe(({ choice, device }) => {
  document.documentElement.dataset.theme =
    choice ?? (device ? "dark" : "light");
});
// The device can change at any time, not just while the choice shows.
deviceTheme.onchange = (e) => useTheme.setState({ device: e.matches });

const choices = [
  { id: "themeDevice", choice: null, name: "Automatic" },
  { id: "themeLight", choice: "light", name: "Light" },
  { id: "themeDark", choice: "dark", name: "Dark" },
] as const;
/** Without a choice of its own, the app looks like the rest of the device. */
export function ThemeChoice() {
  const chosen = useTheme((s) => s.choice);
  return (
    <Segments label={tr("Appearance")}>
      {choices.map(({ id, choice, name }) => (
        <Button
          key={id}
          id={id}
          aria-pressed={chosen === choice}
          onClick={() => {
            useTheme.setState({ choice });
            try {
              if (choice) localStorage.setItem("tanzraum-theme", choice);
              else localStorage.removeItem("tanzraum-theme");
            } catch {}
          }}
        >
          {tr(name)}
        </Button>
      ))}
    </Segments>
  );
}
