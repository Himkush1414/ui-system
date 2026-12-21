// UI's settings as search results (Settings' search and the launcher): every
// row and section of every page, read from the Settings source itself, plus
// every module card.
import { MODULES } from "./modules";
import { buildIndex, search, type Hit } from "./searchIndex";
import settingsSource from "../views/Settings.tsx?raw";

export { search, type Hit };

/** Page ids and their names, as the Settings sidebar shows them. */
export const PAGE_NAMES: Record<string, string> = {
  home: "Home", general: "General", packs: "UI Packs", dock: "Dock", topbar: "Top Bar", notch: "Notch", topright: "Top Right",
  corners: "Hot Corners", appearance: "Appearance", wallpaper: "Live Wallpaper", motion: "Animations", about: "About",
};

let INDEX: Hit[] | undefined;
export function settingsIndex(): Hit[] {
  INDEX ??= [
    ...MODULES.filter((m) => m.built).map((m): Hit => ({ page: "home", label: m.name, hint: m.summary, kind: "module" })),
    ...buildIndex(settingsSource),
  ];
  return INDEX;
}
