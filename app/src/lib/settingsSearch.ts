// UI's settings as search results (Settings' search and the launcher): every
// row and section of every page, read from the Settings source itself while the
// pages are built (settings-index.ts), plus every module card.
import { MODULES, isActive } from "./modules";
import { search, type Hit } from "./searchIndex";
import settingsHits from "../views/Settings.tsx?index";
import notchHits from "../views/notch/Setup.tsx?index";
import { ipc } from "./ipc";

export { search, type Hit };

/** Page ids and their names, as the Settings sidebar shows them. */
export const PAGE_NAMES: Record<string, string> = {
  home: "Home", features: "Modules", general: "General", packs: "UI Packs", dock: "Dock", topbar: "Top Bar", notch: "Notch", topright: "Drop-downs",
  corners: "Hot Corners", grid: "App Grid", wings: "Status Wings", side: "Side Panel", appearance: "Appearance", wallpaper: "Live Wallpaper", motion: "Animations", about: "About",
};

let INDEX: Hit[] | undefined;
export function settingsIndex(): Hit[] {
  INDEX ??= [
    ...MODULES.filter((m) => m.built).map((m): Hit => ({ page: "features", label: m.name, hint: m.summary, kind: "module" })),
    ...settingsHits,
    ...notchHits,
  ];
  return INDEX;
}

/** The name of a page a hit is on. "notch:look" is inside the notch itself. */
export const pageName = (id: string) => PAGE_NAMES[id.split(":")[0]] ?? id;

/** Open a found setting where it lives: in Settings, or in the notch. With
 *  the notch away, Settings shows where to switch it on. */
export async function openSetting(page: string, label: string) {
  if (!page.startsWith("notch:")) return ipc.settingsJump(page, label);
  const [config, safety] = await Promise.all([ipc.config(), ipc.safety()]);
  if (isActive(config.modules, "notch") && !safety.suspended) return ipc.broadcast("notch-setting", [page.slice(6), label]);
  return ipc.settingsJump("notch", "Use the notch");
}
