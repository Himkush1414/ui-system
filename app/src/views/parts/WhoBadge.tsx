// Whose browser window it is: the profile's picture in a small circle, or its
// first letter. In the dock at an icon's lower right corner, and in Settings.
import { fileUrl, type BrowserProfile } from "../../lib/ipc";
import { whole } from "../../lib/crisp";
import { badgeOf } from "../../lib/who";
import { usePx } from "./Crisp";

/** `size`: of the icon it sits on; `plain`: on its own, that large itself. */
export function WhoBadge({ who, size, dark, plain }: { who: BrowserProfile; size: number; dark: boolean; plain?: boolean }) {
  const px = usePx();
  // Whole pixels, and never too small to tell two pictures apart.
  const s = plain ? size : Math.max(whole(size * 0.44, px), whole(16, px));
  const rim = whole(size * 0.03, px);
  const { letter, color } = badgeOf(who);
  return (
    <span data-who={who.id} aria-hidden className={`${plain ? "relative shrink-0" : "absolute"} flex items-center justify-center overflow-hidden rounded-full font-bold text-white`} style={{ width: s, height: s, right: plain ? undefined : -whole(size * 0.05, px), bottom: plain ? undefined : -whole(size * 0.04, px), fontSize: s * 0.56, lineHeight: 1, background: who.picture ? (dark ? "#24262c" : "#fff") : color, boxShadow: plain ? undefined : `0 0 0 ${rim}px ${dark ? "rgba(30,32,38,.92)" : "rgba(255,255,255,.95)"}, 0 ${rim}px ${2 * rim}px rgba(0,0,0,.35)` }}>
      {who.picture ? <img src={fileUrl(who.picture)} alt="" draggable={false} className="size-full object-cover" /> : letter}
    </span>
  );
}
