// Settings page icons: a white filled icon of the set (docs/ICONS.md) on a
// coloured rounded tile with a soft top light, from 20 px in the sidebar to
// 44 px in a page header. The notch's own is ours.
import { soft } from "../../lib/shape";
import { Icon, type IconName } from "./Icon";

const PAGE_ICONS: Record<string, IconName> = {
  home: "home",
  features: "app",
  general: "settings",
  packs: "packs",
  dock: "dock",
  topbar: "topbar",
  topright: "panel",
  corners: "corners",
  grid: "app",
  wings: "topbar",
  side: "panel",
  appearance: "appearance",
  wallpaper: "image",
  motion: "motion",
  launcher: "search",
  appGrid: "app",
  statusWings: "topbar",
  sidePanel: "panel",
  about: "about",
  // Modules, on their Home cards.
  topBar: "topbar",
  clock: "clock",
  controlCentre: "controls",
  hotCorners: "corners",
  desktopStrip: "strip",
  windowOverview: "windows",
  rightPanel: "panel",
  grabDesktops: "swipe",
  screensaver: "moon",
  browserProfiles: "people",
  quickNotes: "notes",
  systemMonitor: "system",
  customIcons: "app",
  customCursor: "cursor",
  // In the launcher.
  sum: "calculator",
};

/** The colour of each page's tile. */
export const PAGE_COLORS: Record<string, string> = {
  home: "#0A84FF",
  features: "#FF9F0A",
  general: "#8E8E93",
  packs: "#BF5AF2",
  dock: "#0A84FF",
  topbar: "#30D158",
  notch: "#7D5CF5",
  topright: "#5E5CE6",
  corners: "#FF6B3D",
  grid: "#00B8A9",
  wings: "#34AADC",
  side: "#AF6FE8",
  appearance: "#FF9F0A",
  wallpaper: "#32ADE6",
  motion: "#FF375F",
  about: "#64D2FF",
};

/** A shape flowing out of the screen's edge, with two eyes. */
const NOTCH = (
  <>
    <rect x="2.6" y="3.6" width="14.8" height="12.8" rx="2.6" opacity=".42" />
    <path d="M4.2 3.6h11.6c-1.1 0-1.5.7-1.5 1.7v1.5c0 1.8-1 2.8-2.7 2.8H8.4c-1.7 0-2.7-1-2.7-2.8V5.3c0-1-.4-1.7-1.5-1.7Z" />
    <rect x="8.1" y="5.4" width="1.2" height="2.2" rx=".6" fill="#000" opacity=".4" />
    <rect x="10.7" y="5.4" width="1.2" height="2.2" rx=".6" fill="#000" opacity=".4" />
  </>
);

/** A page's tile: rounded square (radius ~24 % of its size, like an app icon), its
 *  colour with a light from above and a hairline rim, the glyph in white. */
export function PageTile({ id, color, size, shadow }: { id: string; color: string; size: number; shadow?: boolean }) {
  const glyph = Math.round(size * (size > 30 ? 0.64 : 0.72));
  return (
    <span
      className="flex shrink-0 items-center justify-center"
      style={{
        width: size,
        height: size,
        ...soft(size * 0.24),
        background: `linear-gradient(180deg, rgba(255,255,255,.30), rgba(255,255,255,0) 58%), linear-gradient(0deg, rgba(0,0,0,.10), rgba(0,0,0,0) 40%), ${color}`,
        boxShadow: `inset 0 ${size > 30 ? 1 : 0.5}px 0 rgba(255,255,255,.42), inset 0 0 0 var(--hair) rgba(0,0,0,.18)${shadow ? ", var(--lift-2)" : ""}`,
      }}
    >
      {id === "notch" ? (
        <svg width={glyph} height={glyph} viewBox="0 0 20 20" fill="#fff" aria-hidden>
          {NOTCH}
        </svg>
      ) : (
        <span className="block text-white">
          <Icon name={PAGE_ICONS[id] ?? "home"} size={glyph} fill />
        </span>
      )}
    </span>
  );
}
