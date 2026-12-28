// The top bar: no background, white text with a soft shadow (DESIGN_SPEC §2).
// Left: glyph (Start), bold active app name. Right: status items and clock.
// Every item does the real thing or opens the matching Windows page.

import { Ring, useCells } from "./parts/Rings";
import { MOTION, css, timed } from "../lib/motion";
import { Icon } from "./parts/Icon";
import { APP_NAME } from "../lib/brand";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ipc, on, onOwn } from "../lib/ipc";
import { a11yGlass, applyCssVars, useLive, type Settings, type StatusItem } from "../lib/settings";
import { useApps, useAudio, useClock, useMonitor, useNet, usePopupState, usePower, usePrivacy, volumeWaves, wifiBars } from "../lib/shellHooks";
import { DesktopStrip, stripGeometry, useDesktops } from "./parts/DesktopStrip";
import { BarWindow } from "./parts/BarWindow";
import { barItems, windowBar } from "../lib/barItems";
import { BatteryPill, Bell, Bluetooth, Chevron, Ethernet, FourCircles, Glyph, PrivacyDots, Switches, Volume, Wifi } from "./parts/StatusIcons";
import type { NotchNow } from "../lib/wings";

/** Items that have a real backend in this build; others are not drawn. */
const AVAILABLE: StatusItem[] = ["privacy", "tray", "notifications", "controls", "bluetooth", "volume", "wifi", "battery", "controlCenter", "clock", "search", "language"];

export default function TopBar() {
  const live = useLive();
  const mon = useMonitor();
  useEffect(() => {
    if (live) applyCssVars(live.settings);
  }, [live?.settings]);
  if (!live || !mon) return null;
  const mode = live.settings.topbar.mode;
  const barOn = mode !== "hidden" && mode !== "island";
  // This window is the monitor's host: the watchers (hot corners, right edge,
  // grab) run whether or not the Top Bar module shows the bar.
  return (
    <>
      <Watchers s={live.settings} width={mon.width} height={mon.height} monIndex={mon.index} />
      {barOn ? <Bar s={live.settings} width={mon.width} height={mon.height} monIndex={mon.index} /> : <Gone />}
    </>
  );
}

/** No bar (Top Bar module off): the window stays out of the way, invisible. */
function Gone() {
  useEffect(() => {
    ipc.place(0, 0, 1, 1, false);
  }, []);
  return null;
}

/** Beside each sign of the bar, in CSS px: usually, and at least (beside a wide notch). */
const [PAD, PAD_MIN] = [7, 3];
/** Bar height in CSS px (the watchers keep clear of where the bar would be). */
const barHeight = (s: Settings, height: number) => Math.round(((windowBar(s) ? Math.max(3, s.topbar.heightVh) : s.topbar.heightVh) / 100) * height);

/** Hot corners, the right-edge panel and the grab gesture: each is its own
 *  module and works with or without the bar. Unmounting (module off, window
 *  gone, UI System Off) removes what each installed. */
function Watchers({ s, width, height, monIndex }: { s: Settings; width: number; height: number; monIndex: number }) {
  const h = barHeight(s, height);
  // Registered with no thickness, only to hear about full-screen apps (corners
  // and edges stay quiet over them). It reserves no space.
  useEffect(() => {
    ipc.reserve("top", 1);
    return () => void ipc.reserve("top", 0);
  }, []);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const un = onOwn<boolean>("fullscreen", setFullscreen);
    return () => void un.then((f) => f());
  }, []);
  // Grab the empty desktop to switch desktops (one hook for all monitors: the
  // first monitor's window owns it; going away, or Off, removes it).
  const grabMs = monIndex === 0 && s.gestures.grabDesktop ? s.gestures.holdMs : null;
  // (Settled a moment later, so on/off calls can't reach the app out of order.)
  useEffect(() => {
    const t = window.setTimeout(() => void ipc.grab(grabMs), 60);
    return () => window.clearTimeout(t);
  }, [grabMs]);
  useEffect(() => () => void ipc.grab(null), []);
  // Notification Center: rest at the right edge (not in its corners, not with
  // a mouse button held, not over a fullscreen app, not when the dock lives on
  // that edge) and the panel comes out.
  const rightOn = s.reveal.rightEdge && !(s.active.dock && s.dock.position === "right") && !fullscreen && height > 0;
  const beside = s.active.sidePanel && s.side.edge === "right";
  useEffect(() => {
    if (!rightOn) return void ipc.edgeWatch("right", null);
    // The side panel has the middle of its edge; the part above it stays ours.
    ipc.edgeWatch("right", [width - 2, h + 8, 2, Math.max(40, beside ? height * 0.36 - h - 20 : height - h - 56)], s.reveal.rightEdgeMs, true);
    const un = onOwn<string>("edge-hit", (id) => id === "right" && void ipc.popupOpen("notification-center", [width - 1, 0, 1, h], null));
    return () => {
      void un.then((f) => f());
      ipc.edgeWatch("right", null);
    };
  }, [rightOn, beside, width, height, h, s.reveal.rightEdgeMs]);
  // Hot corners (corners.rs watches; this window registers its monitor's four
  // and opens UI System's own actions). Sleep's note sits in its corner.
  const hc = s.hotCorners;
  const anyCorner = [hc.tl, hc.tr, hc.bl, hc.br].some((c) => c !== "none");
  useEffect(() => {
    if (!anyCorner) return void ipc.cornersSet(null);
    ipc.cornersSet({ tl: hc.tl, tr: hc.tr, bl: hc.bl, br: hc.br, delayMs: hc.delayMs, lockSaver: hc.lockSaver });
    return () => void ipc.cornersSet(null);
  }, [anyCorner, hc.tl, hc.tr, hc.bl, hc.br, hc.delayMs, hc.lockSaver]);
  useEffect(() => {
    const act = onOwn<string>("corner-action", (a) => {
      if (a === "notifications") void ipc.popupOpen("notification-center", [width - 1, 0, 1, h], null);
      else if (a === "controls") void ipc.popupOpen("controls", [width - 120, 0, 30, h], null);
      else if (a === "strip") window.dispatchEvent(new Event("uis-open-strip"));
    });
    const note = onOwn<string>("corner-note", (c) => {
      if (!c) return;
      const x = c.endsWith("l") ? 0 : width - 1;
      const y = c.startsWith("t") ? 0 : height - 1;
      void ipc.popupOpen("corner-sleep", [x, y, 1, c.startsWith("t") ? h : 1], null);
    });
    return () => {
      void act.then((f) => f());
      void note.then((f) => f());
    };
  }, [width, height, h]);
  return null;
}

/** Its strips along the screen's edges (edges.rs). */
const EDGES = ["top", "top-right", "centre", "bottom"];

function Bar({ s, width, height, monIndex }: { s: Settings; width: number; height: number; monIndex: number }) {
  const h = barHeight(s, height);
  const { apps, fg } = useApps();
  const power = usePower();
  const cells = useCells(null, s.wireless.on, false);
  const audio = useAudio();
  const net = useNet();
  const popup = usePopupState();
  const privacy = usePrivacy();
  const t = s.topbar;
  const own = windowBar(s);
  const language = useLanguage(own && barItems(t).includes("language"), fg?.hwnd);
  // It is being arranged: it stays out, whatever is below it.
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    const un = on<boolean>("topbar-edit", setEdit);
    return () => void un.then((f) => f());
  }, []);
  useEffect(() => {
    if (!own || !edit) {
      if (edit) setEdit(false);
      S.holds.delete("edit");
      F.current.apply();
      return;
    }
    S.holds.add("edit");
    F.current.apply();
  }, [own, edit]);

  const desktops = useDesktops();
  const deskCount = desktops?.desktops.length ?? 1;

  // Nothing of the bar is under the notch: how far that reaches from the middle.
  // What the notch says of itself counts (a song makes it wider); open or with a
  // message it lies over the bar for a moment, and nothing moves for that.
  const [notchW, setNotchW] = useState(0);
  useEffect(() => {
    if (!s.active.notch) return;
    const un = on<NotchNow>("notch-now", (n) => n.monitor === monIndex && ["closed", "badge"].includes(n.state) && setNotchW(n.w));
    void ipc.broadcast("notch-ask", monIndex);
    return () => void un.then((f) => f());
  }, [s.active.notch, monIndex]);
  const clear = s.active.notch ? Math.max((s.notch.sizes[s.notch.style]?.w ?? 150) / 2 + 60, notchW / 2 + 14) : 0;
  // All at the left: the signs go on behind the notch if they do not fit before it.
  const leftRow = useRef<HTMLDivElement>(null);
  const signRow = useRef<HTMLDivElement>(null);
  const [jump, setJump] = useState(0);
  useLayoutEffect(() => {
    const [a, b] = [leftRow.current, signRow.current];
    if (!a || !b) return;
    const from = a.offsetLeft + a.offsetWidth + 8;
    const next = clear && from + b.offsetWidth > width / 2 - clear ? Math.max(0, Math.ceil(width / 2 + clear - from)) : 0;
    if (Math.abs(next - jump) > 1) setJump(next);
  });
  // In two halves: the right one is as wide as its signs and today's date, and on a
  // small screen that can be more than there is beside a wide notch. Then the signs
  // come closer together, and if that is not enough, our own go to the left half.
  const ownSigns = useRef<HTMLDivElement>(null);
  const rightRow = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ pad: PAD, over: false });
  useLayoutEffect(() => {
    const [l, o, r] = [leftRow.current, ownSigns.current, rightRow.current];
    if (!l || !o || !r) return;
    const count = (e: HTMLElement) => e.querySelectorAll("button").length;
    const wide = (e: HTMLElement) => e.getBoundingClientRect().width;
    // How wide each would be with the usual space, whatever it has now.
    const usual = (e: HTMLElement) => wide(e) + 2 * count(e) * (PAD - fit.pad);
    const [both, n] = [usual(o) + usual(r), count(o) + count(r)];
    const start = l.getBoundingClientRect().right - (fit.over ? wide(o) : 0);
    const plan = (spare: number) => {
      const room = width / 2 - clear - PAD - spare;
      const pads = (w: number, k: number) => (!clear || w <= room ? PAD : Math.max(PAD_MIN, Math.floor(PAD - (w - room) / (2 * k))));
      const over = !!clear && both - 2 * n * (PAD - PAD_MIN) > room && start + usual(o) <= width / 2 - clear - spare;
      return { over, pad: over ? pads(usual(r), count(r)) : pads(both, n) };
    };
    // Closer at once; further apart again only with a pixel to spare, so that it never goes to and fro.
    const [now, later] = [plan(0), plan(1)];
    const loose = (f: typeof fit) => f.pad - (f.over ? 100 : 0);
    const next = loose(now) < loose(fit) ? now : loose(later) > loose(fit) ? later : fit;
    if (next !== fit) setFit(next);
  });

  // The Desktop strip module on or off: watch the top centre or stop.
  useEffect(() => void F.current.watchEdges(), [s.active.desktopStrip, s.active.notch]);
  const notchHere = useRef(s.active.notch);
  notchHere.current = s.active.notch;
  // The strip also drops from a hot corner (Watchers sends the event).
  useEffect(() => {
    const open = () => F.current.openStrip();
    window.addEventListener("uis-open-strip", open);
    return () => window.removeEventListener("uis-open-strip", open);
  }, []);
  const strip = stripGeometry(width, deskCount);
  const stripTop = h + s.topbar.dropdown.gap; // the same clear gap as every drop-down
  const stripX = Math.round((width - strip.w) / 2);
  const winH = stripTop + strip.h + 24; // room for the strip and its shadow
  const stripRect: Rect = [stripX, stripTop, strip.w, strip.h];
  const dark = document.documentElement.dataset.theme !== "light";

  // ------------------------------------------------------------ smart hide
  // Like the dock: shown on an empty desktop, slides away when a window touches
  // it (maximized windows included: nothing reserves space, so showing or
  // hiding never resizes or moves a window), and comes out over the window when
  // the cursor rests at the top edge, or reaches the bottom edge (with the dock).
  // Resting longer at the top centre drops the desktops strip below it.
  type Rect = [number, number, number, number];
  const barEl = useRef<HTMLDivElement>(null);
  const stripEl = useRef<HTMLDivElement>(null);
  const [stripOpen, setStripOpen] = useState(false);
  const S = useRef({
    /** A window touches it. */
    window: false,
    /** That, or "Hide" is on: it slides away. */
    covered: false,
    hidden: false,
    hideDone: false,
    holds: new Set<string>(),
    stripOpen: false,
    dockActive: false,
    hideTimer: 0,
    slideTimer: 0,
    centreTimer: 0,
    stripAnimTil: 0,
    thumbTimer: 0,
    popupOpen: false,
  }).current;
  S.popupOpen = popup.open !== null;
  const r = s.reveal;
  const msOf = (hide: boolean) => Math.round((hide ? MOTION.hide : MOTION.show).ms / s.animations.speed);
  const curveOf = (hide: boolean) => (hide ? MOTION.hide : MOTION.show).curve;
  const away = t.away;
  const leaveMs = away.on ? away.leave : r.hideDelayMs;
  const reduce = s.animations.reduceMotion;
  // The quiet middle of the bar, away from its items.
  const leftEnd = useRef(0);
  const rightStart = useRef(width);
  const centre = (): [number, number] => {
    const a = Math.max(leftEnd.current + 24, width * 0.3);
    const b = Math.min(rightStart.current - 24, width * 0.7);
    return b - a > 40 ? [a, b] : [width * 0.4, width * 0.6];
  };

  const sendHit = () => {
    if (S.hidden && S.hideDone) return void ipc.hit([]);
    const rects: Rect[] = [[0, 0, width, h]];
    if (S.stripOpen) rects.push(stripRect);
    ipc.hit(rects);
  };
  const watchEdges = () => {
    if (!S.covered) {
      for (const id of EDGES) ipc.edgeWatch(id, null);
      return;
    }
    // While covered: the bottom edge brings the bar out with the dock, the top
    // edge brings it out, and resting on at the top centre drops the strip (the
    // cursor resting there makes no pointer events, so this is watched natively).
    const [a, b] = centre();
    // Hidden by "Hide" it is only the top edge that calls it.
    ipc.edgeWatch("bottom", away.on ? null : [0, height - 2, width, 2], r.dockDelayMs, false, "bottom", r.zonePx);
    // Both hidden: the top centre brings the notch, the rest of the edge the bar.
    const beside = away.on && s.active.notch;
    ipc.edgeWatch("top", [0, 0, beside ? width * 0.3 : width, 2], r.topbarDelayMs, false, "top", r.zonePx);
    ipc.edgeWatch("top-right", beside ? [width * 0.7, 0, width * 0.3, 2] : null, r.topbarDelayMs, false, "top", r.zonePx);
    // With the notch on, the top centre is the notch's (D-080).
    if (s.active.desktopStrip && !s.active.notch) ipc.edgeWatch("centre", [a, 0, b - a, 2], r.topbarDelayMs + r.desktopsDelayMs, false, "top", r.zonePx);
    else ipc.edgeWatch("centre", null);
  };
  const apply = () => {
    const hide = S.covered && S.holds.size === 0 && !S.stripOpen && !S.popupOpen;
    if (hide === S.hidden) return;
    S.hidden = hide;
    S.hideDone = false;
    clearTimeout(S.slideTimer);
    barGlass();
    const el = barEl.current;
    const ms = msOf(hide);
    if (el) {
      el.style.transition = reduce ? `opacity ${ms}ms ease` : `transform ${ms}ms ${css(curveOf(hide))}, opacity ${ms}ms ease`;
      if (reduce) el.style.opacity = hide ? "0" : "1";
      else el.style.transform = hide ? `translate3d(0, ${-(h + 8)}px, 0)` : "none";
    }
    if (hide)
      S.slideTimer = window.setTimeout(() => {
        if (!S.hidden) return;
        S.hideDone = true;
        sendHit();
      }, ms + 20);
    sendHit();
  };
  /** The bar's own glass: while it is out over a window, or always with
   *  "Show top bar background" (macOS 26's "Show menu bar background"). */
  const lastBarGlass = useRef("");
  const barGlass = () => {
    const on = !S.hidden && (S.window || t.background);
    const key = `${on}:${width}:${h}`;
    if (key === lastBarGlass.current) return;
    const first = !lastBarGlass.current;
    lastBarGlass.current = key;
    ipc.glassPlace([0, 0, width, h], 0, "bar");
    ipc.glassSlide(0, on ? 0 : -(h + 8), first || reduce ? 0 : msOf(!on), curveOf(!on), "bar");
  };
  /** The cursor may have left the bar (and strip): check, then let go. */
  const maybeHide = (delay = leaveMs) => {
    clearTimeout(S.hideTimer);
    S.hideTimer = window.setTimeout(async () => {
      S.hideTimer = 0;
      const c = await ipc.cursor();
      const inBar = !!c && c[1] >= 0 && c[1] <= h + 2 && c[0] >= 0 && c[0] <= width;
      const [x, y, w, hh] = stripRect;
      const inStrip = !!c && S.stripOpen && c[0] >= x - 8 && c[0] <= x + w + 8 && c[1] >= h && c[1] <= y + hh + 8;
      if (inBar || inStrip) {
        S.holds.add("hover");
        return;
      }
      S.holds.delete("hover");
      S.holds.delete("top");
      if (!S.dockActive) S.holds.delete("bottom");
      if (S.stripOpen) closeStrip();
      apply();
    }, delay);
  };

  // ------------------------------------------------------------ desktops strip
  const openStrip = () => {
    if (!s.active.desktopStrip) return;
    if (S.stripOpen || deskCount < 1 || s.topbar.mode !== "macbook") return;
    S.stripOpen = true;
    S.holds.add("hover");
    apply();
    // The drop starts once the cards are on the page (at once if still there).
    if (stripMounted.current) dropStrip(true);
    else setStripOpen(true);
  };
  const stripMounted = useRef(false);
  stripMounted.current = stripOpen;
  /** `back`: it was still on its way out, and turns round where it is. */
  const dropStrip = (back = false) => {
    const off = -(strip.h + 6);
    const dur = timed(MOTION.show, s.animations);
    // The native glass under the strip drops with it, clipped to the strip's
    // place so it never shows behind the bar on its way down.
    ipc.glassPlace(stripRect, Math.round(strip.cardW * 0.09), "strip", [stripX - 2, stripTop, strip.w + 4, strip.h + 2]);
    ipc.glassSlide(0, 0, dur, MOTION.show.curve, "strip", back ? undefined : [0, off]);
    S.stripAnimTil = performance.now() + dur + 30;
    sendHit();
    // Live window previews once the cards are still (DWM draws them in place).
    window.clearTimeout(S.thumbTimer);
    S.thumbTimer = window.setTimeout(() => F.current.showThumbs(), dur + 40);
    const el = stripEl.current;
    if (el) {
      if (!back) {
        el.style.transition = "none";
        el.style.transform = `translate3d(0, ${off}px, 0)`;
        void el.offsetHeight;
      }
      el.style.transition = `transform ${dur}ms ${css(MOTION.show.curve)}`;
      el.style.transform = "none";
    }
  };
  const dropRef = useRef(dropStrip);
  dropRef.current = dropStrip;
  useLayoutEffect(() => {
    if (stripOpen && S.stripOpen) dropRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stripOpen]);
  const showThumbs = () => {
    if (!S.stripOpen || !stripEl.current) return;
    const cards = [...stripEl.current.querySelectorAll("[data-card]")].map((e) => {
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height] as [number, number, number, number];
    });
    void ipc.desktopsThumbs(cards);
  };
  const closeStrip = () => {
    if (!S.stripOpen) return;
    S.stripOpen = false;
    window.clearTimeout(S.thumbTimer);
    void ipc.desktopsThumbs([]);
    const off = -(strip.h + 6);
    const dur = timed(MOTION.hide, s.animations);
    ipc.glassSlide(0, off, dur, MOTION.hide.curve, "strip");
    const el = stripEl.current;
    if (el) {
      el.style.transition = `transform ${dur}ms ${css(MOTION.hide.curve)}`;
      el.style.transform = `translate3d(0, ${off}px, 0)`;
    }
    window.setTimeout(() => {
      if (S.stripOpen) return;
      setStripOpen(false);
      sendHit();
    }, dur + 10);
  };
  const pick = (i: number) => {
    closeStrip();
    S.holds.delete("hover");
    S.holds.delete("top");
    ipc.desktopSwitch(i);
    maybeHide();
  };

  useEffect(() => {
    ipc.place(0, 0, width, winH);
    ipc.reserve("top", h); // registers for full-screen notices only (no space)
    ipc.dockArea(0, 0, width, h);
    sendHit();
    watchEdges();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, h, winH]);
  useEffect(() => {
    watchEdges();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.topbarDelayMs, r.desktopsDelayMs, r.dockDelayMs, r.zonePx]);
  // "Hide" or "Show" was chosen.
  const awayNow = useRef(away.on);
  awayNow.current = away.on;
  useEffect(() => {
    S.covered = S.window || away.on;
    if (!S.covered) S.holds.clear();
    else S.holds.delete("bottom");
    apply();
    watchEdges();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [away.on]);
  useEffect(() => {
    apply();
    if (!S.popupOpen) maybeHide();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popup.open]);
  // Latest handlers, for listeners subscribed once.
  const F = useRef({ apply, maybeHide, openStrip, barGlass, watchEdges, centre, r, showThumbs, leaveMs });
  F.current = { apply, maybeHide, openStrip, barGlass, watchEdges, centre, r, showThumbs, leaveMs };
  // A desktop switched or windows moved while the strip is down: new previews.
  useEffect(() => {
    if (S.stripOpen && performance.now() > S.stripAnimTil) F.current.showThumbs();
  }, [desktops, apps]);
  useEffect(() => () => void ipc.desktopsThumbs([]), []);
  // "Show top bar background" switched: the bar's glass follows at once.
  useEffect(() => void F.current.barGlass(), [t.background]);
  useEffect(() => {
    const set = (c: boolean) => {
      S.window = c;
      S.covered = c || awayNow.current;
      if (!S.covered) S.holds.clear();
      F.current.apply();
      F.current.barGlass();
      F.current.watchEdges();
    };
    // The event is newer than the reply if it arrives first.
    let heard = false;
    ipc.dockCovered().then((c) => heard || set(c));
    const uns = [
      onOwn<boolean>("dock-covered", (c) => ((heard = true), set(c))),
      onOwn<string>("edge-hit", (id) => {
        if (id === "right") return; // the Notification Center (below)
        clearTimeout(S.hideTimer);
        if (id === "top" || id === "top-right") S.holds.add("top");
        else if (id === "bottom") S.holds.add("bottom");
        else if (id === "centre") {
          S.holds.add("top");
          F.current.openStrip();
        }
        F.current.apply();
      }),
      onOwn<string>("edge-left", (id) => {
        if (id === "right") return;
        if (id === "bottom" && S.dockActive) return; // stays while the dock is out
        if (id === "centre") return;
        if (id === "top" || id === "top-right") S.holds.delete("top");
        if (id === "bottom") S.holds.delete("bottom");
        F.current.maybeHide();
      }),
      on<{ mon: number; revealed: boolean; active: boolean }>("dock-hold", (d) => {
        if (d.mon !== monIndex) return;
        // Hidden by "Hide": it does not come along with the dock.
        S.dockActive = d.active && !awayNow.current;
        if (d.revealed && !awayNow.current) {
          clearTimeout(S.hideTimer);
          S.holds.add("bottom");
          F.current.apply();
        } else if (!d.active && S.holds.has("bottom")) {
          S.holds.delete("bottom");
          F.current.maybeHide();
        }
      }),
    ];
    // Over the bar: stay. Resting at the very top of its quiet middle: the strip.
    const move = (e: PointerEvent) => {
      // Sliding away (or gone): only the edge zones bring it back.
      if (S.hidden) return;
      clearTimeout(S.hideTimer);
      if (S.covered) S.holds.add("hover");
      const [a, b] = F.current.centre();
      const atTop = !notchHere.current && e.clientY <= 1.5 && e.clientX >= a && e.clientX <= b;
      if (atTop && !S.centreTimer && !S.stripOpen) S.centreTimer = window.setTimeout(() => ((S.centreTimer = 0), F.current.openStrip()), F.current.r.desktopsDelayMs);
      else if (!atTop && S.centreTimer) {
        clearTimeout(S.centreTimer);
        S.centreTimer = 0;
      }
    };
    const leave = () => {
      clearTimeout(S.centreTimer);
      S.centreTimer = 0;
      if (performance.now() < S.stripAnimTil) return; // the region changing, not the pointer
      F.current.maybeHide(S.stripOpen ? 250 : F.current.leaveMs);
    };
    window.addEventListener("pointermove", move);
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    return () => {
      for (const u of uns) void u.then((f) => f());
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monIndex]);
  useEffect(
    () => () => {
      for (const id of EDGES) ipc.edgeWatch(id, null);
    },
    [],
  );
  // Native glass for the strip: same look as the dock.
  useEffect(() => {
    const tint = (dark ? s.dock.tintDark : s.dock.tintLight).split(",").map((v) => Number(v.trim()));
    const g = a11yGlass(s, [tint[0], tint[1], tint[2], Math.max(0.35, s.dock.opacity)], dark ? [255, 255, 255, 0.16] : [0, 0, 0, 0.1]);
    ipc.glassStyle(g.tint, g.stroke, s.dock.blur, "strip", s.dock.edge, s.dock.reflection);
    if (!S.stripOpen) ipc.glassSlide(0, -(strip.h + 6), 0, MOTION.hide.curve, "strip");
    // Over a window the bar gets frosted glass of its own: dark with white
    // text in Dark mode, light with dark text in Light mode.
    const b = a11yGlass(s, dark ? [28, 28, 30, 0.5] : [246, 246, 248, 0.62], [255, 255, 255, 0]);
    ipc.glassStyle(b.tint, b.stroke, s.dock.blur, "bar");
  }, [dark, s, strip.h]);

  // The app name follows the foreground window; our own windows don't count.
  const lastName = useRef("File Explorer");
  const name = fg?.name && fg.name !== "UI System" && fg.name !== APP_NAME ? fg.name : lastName.current;
  lastName.current = name === "Desktop" ? "File Explorer" : name;
  const fgApp = useMemo(() => apps.find((a) => a.key === fg?.key), [apps, fg]);

  const items = barItems(t)
    .filter((i) => i !== "language" || language)
    .filter((i) => AVAILABLE.includes(i))
    .filter((i) => i !== "battery" || power?.hasBattery || cells.length)
    .filter((i) => i !== "volume" || audio?.available)
    .filter((i) => i !== "bluetooth" || net?.bluetoothPresent)
    .filter((i) => i !== "wifi" || net)
    // The privacy indicator shows only while an app is using something.
    .filter((i) => i !== "privacy" || (privacy && (privacy.microphone.length || privacy.camera.length || privacy.location.length)));

  const sign = (
      <Item
        pressed={popup.open === "system"}
        label="Start"
        onClick={() => void (s.appGrid.sign ? ipc.gridOpen() : Promise.resolve(false)).then((ok) => ok || ipc.action("start"))}
        onContext={(el) => popup.toggle("system", el)}
        pad={9}
      >
        <Glyph size={own ? 16 : 15} />
      </Item>
  );
  const left = (
    <>
      {sign}
      {t.showAppName && (
        <Item
          pressed={popup.open === "app"}
          label={`${lastName.current} menu`}
          onClick={(el) =>
            popup.toggle("app", el, {
              name: lastName.current,
              hwnd: fg?.hwnd ?? 0,
              hwnds: fgApp?.windows.map((w) => w.hwnd) ?? [],
              exe: fgApp?.exe ?? null,
            })
          }
        >
          <span className="font-bold tracking-[-0.005em]">{lastName.current}</span>
        </Item>
      )}
    </>
  );

  // UI System's own menu (Settings, Off): reachable while Windows' taskbar is hidden.
  const uis = t.showUiSystem ? (
    <Item key="uis" pressed={popup.open === "uis"} label={APP_NAME} onClick={(el) => popup.toggle("uis", el)}>
      <Icon name="power" size={17} />
    </Item>
  ) : null;
  const usageItem = s.active.systemMonitor ? <Usage key="usage" show={s.monitor.show} /> : null;
  const one = (it: StatusItem) => {
    switch (it) {
      case "tray":
        return (
          <Item key={it} label="Show hidden icons" onClick={() => ipc.action("tray")}>
            <Chevron size={16} />
          </Item>
        );
      case "privacy":
        return privacy ? (
          <Item
            key={it}
            pressed={popup.open === "privacy"}
            label={`In use: ${[privacy.microphone.length && "microphone", privacy.camera.length && "camera", privacy.location.length && "location"].filter(Boolean).join(", ")}`}
            onClick={(el) => popup.toggle("privacy", el)}
          >
            <PrivacyDots mic={privacy.microphone.length > 0} cam={privacy.camera.length > 0} loc={privacy.location.length > 0} />
          </Item>
        ) : null;
      case "controls":
        return (
          <Item key={it} pressed={popup.open === "controls"} label="Controls" onClick={(el) => popup.toggle("controls", el)}>
            <FourCircles size={16} />
          </Item>
        );
      case "notifications":
        return (
          <Item key={it} pressed={popup.open === "notifications"} label="Notifications" onClick={(el) => popup.toggle("notifications", el)}>
            <Bell size={16} />
          </Item>
        );
      case "volume":
        return audio ? (
          <Item
            key={it}
            pressed={popup.open === "volume"}
            label={`Volume ${Math.round(audio.level * 100)}%${audio.muted ? ", muted" : ""}`}
            onClick={(el) => popup.toggle("volume", el)}
            onWheel={(dy) => ipc.audioSet(Math.max(0, Math.min(1, audio.level + (dy < 0 ? 0.02 : -0.02))))}
          >
            <Volume size={17} level={volumeWaves(audio)} muted={audio.muted || audio.level <= 0.001} />
          </Item>
        ) : null;
      case "wifi":
        return net ? (
          <Item key={it} pressed={popup.open === "network"} label={netLabel(net)} onClick={(el) => popup.toggle("network", el)}>
            {net.wifiPresent && (net.wifiConnected || !hasWired(net)) ? (
              <Wifi size={17} level={wifiBars(net.signal)} off={net.wifiOn === false || !net.wifiConnected} />
            ) : net.connectivity === "none" ? (
              <Wifi size={17} off />
            ) : (
              <Ethernet size={16} />
            )}
          </Item>
        ) : null;
      case "bluetooth":
        return net ? (
          <Item key={it} pressed={popup.open === "bluetooth"} label={`Bluetooth ${net.bluetoothOn ? "on" : "off"}`} onClick={(el) => popup.toggle("bluetooth", el)}>
            <Bluetooth size={16} off={!net.bluetoothOn} />
          </Item>
        ) : null;
      case "battery":
        return power || cells.length ? (
          <span key={it} className="flex h-full items-center">
          {cells.length > 0 && <span className="flex items-center" style={{ paddingInline: 5 }}>{cells.map((c, i) => <Ring key={c.id} cell={c} size={own ? 20 : 18} gap={i < cells.length - 1 ? 6 : 0} reduce={s.animations.reduceMotion} />)}</span>}
          {power?.hasBattery && <Item pressed={popup.open === "battery"} label={`Battery ${power.percent ?? ""}%`} onClick={(el) => popup.toggle("battery", el, power)}>
            {own && <span className="mr-[6px] font-semibold tabular-nums">{power.percent ?? "–"}%</span>}
            <BatteryPill percent={power.percent ?? 0} charging={power.charging || own && (power.percent ?? 0) >= 15 && !power.saver} bolt={power.charging} saver={power.saver} height={own ? 14 : 13} />
          </Item>}
          </span>
        ) : null;
      case "controlCenter":
        return (
          <Item key={it} pressed={popup.open === "control-center"} label="Control Center" onClick={(el) => popup.toggle("control-center", el)}>
            <Switches size={16} />
          </Item>
        );
      case "clock":
        return <Clock key={it} s={s} apart={own} />;
      case "search":
        return (
          <Item key={it} label="Search" onClick={() => void ipc.launcherOpen().then((ok) => ok || ipc.action("start"))}>
            <Icon name="search" size={17} />
          </Item>
        );
      case "language":
        return language ? (
          <Item key={it} label={`Input language ${language}. Next one`} onClick={() => ipc.action("input-language")}>
            <span className="font-semibold tracking-[.01em]">{language}</span>
          </Item>
        ) : null;
      default:
        return null;
    }
  };
  const right = own ? [] : items.map(one);

  const mode = t.mode;
  const tight = { "--bar-pad": `${fit.pad}px` } as CSSProperties;
  const ourSigns = <div ref={ownSigns} className="flex items-center" style={tight}>{uis}{usageItem}</div>;
  const bar = (
    <div
      ref={barEl}
      data-bar
      onContextMenu={(e) => {
        // On the bar itself, not one of its items; it opens at the cursor.
        if (e.defaultPrevented) return;
        e.preventDefault();
        if (!(e.target as HTMLElement).closest("button")) popup.toggle("topbar-quick", { getBoundingClientRect: () => new DOMRect(e.clientX, 0, 1, h) } as HTMLElement);
      }}
      className={`fixed inset-x-0 top-0 flex select-none items-center ${dark ? "text-white" : "text-black/[.86]"}`}
      style={{
        height: h,
        fontSize: t.fontSize * s.appearance.textScale,
        // A soft halo of the opposite tone keeps the text readable on any wallpaper.
        textShadow: t.textShadow ? (dark ? "var(--lift-1), 0 0 1px rgba(0,0,0,.30)" : "0 0 3px rgba(255,255,255,.75), 0 0 1px rgba(255,255,255,.6)") : undefined,
        filter: t.textShadow ? (dark ? "drop-shadow(0 0 .7px rgba(0,0,0,.85)) drop-shadow(0 .5px 2.5px rgba(0,0,0,.55))" : "drop-shadow(0 0 .8px rgba(255,255,255,.7)) drop-shadow(0 0 2.5px rgba(255,255,255,.6))") : undefined,
        paddingLeft: 19 - 9,
        paddingRight: 14 - 7,
      }}
    >
      {/* The Windows sign and the app are at the left in every layout. */}
      {own ? (
        <BarWindow
          s={s} width={width} h={h} dark={dark} start={sign} extra={<>{uis}{usageItem}</>}
          apps={apps} fg={fg} items={items} one={one} edit={edit}
          onDone={() => (setEdit(false), void ipc.broadcast("topbar-edit", false), maybeHide())}
          onAdd={(el) => popup.toggle("topbar-items", el)}
          onTabMenu={(el, a) => popup.toggle("app", el, { name: a.name, hwnd: a.windows[0]?.hwnd ?? 0, hwnds: a.windows.map((w) => w.hwnd), exe: a.exe ?? null })}
          clear={clear}
          onMiddle={(from, to) => ((leftEnd.current = from), (rightStart.current = to))}
        />
      ) : mode === "left" ? (
        <>
          <div ref={leftRow} className="flex items-center">{left}</div>
          <div className="w-2" />
          <div ref={signRow} className="flex items-center" style={{ marginLeft: jump }}>{uis}{usageItem}{right}</div>
          <div className="flex-1" />
        </>
      ) : (
        <>
          <div className="flex items-center" ref={(el) => ((leftRow.current = el), void (el && (leftEnd.current = el.getBoundingClientRect().right)))}>
            {left}
            {fit.over && ourSigns}
          </div>
          <div className="flex-1" />
          <div className="flex items-center" ref={(el) => void (el && (rightStart.current = el.getBoundingClientRect().left))}>
            {!fit.over && ourSigns}
            <div ref={rightRow} className="flex items-center" style={tight}>{right}</div>
          </div>
        </>
      )}
    </div>
  );
  return (
    <>
      {bar}
      {desktops && (stripOpen || S.stripOpen) && (
        <div className="fixed overflow-hidden" style={{ left: stripX, top: stripTop, width: strip.w, height: strip.h }}>
          <div ref={stripEl} style={{ transform: `translate3d(0, ${-(strip.h + 6)}px, 0)` }}>
            <DesktopStrip state={desktops} width={width} open={stripOpen} dark={dark} onPick={pick} />
          </div>
        </div>
      )}
    </>
  );
}

/** System monitor module: processor and memory, read every 2 s while shown.
 *  Click: Task Manager. */
function Usage({ show }: { show: "both" | "cpu" | "memory" }) {
  const [u, setU] = useState<{ cpu: number; memory: number; memory_used_gb: number; memory_total_gb: number } | null>(null);
  useEffect(() => {
    let alive = true;
    const tick = () => void ipc.usage().then((v) => alive && setU(v)).catch(() => {});
    tick();
    const t = setInterval(tick, 2000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  if (!u) return null;
  const cpu = `${Math.round(u.cpu)}%`;
  const mem = `${Math.round(u.memory)}%`;
  const label = `Processor ${cpu}, memory ${mem} (${u.memory_used_gb.toFixed(1)} of ${u.memory_total_gb.toFixed(0)} GB). Opens Task Manager.`;
  return (
    <Item label={label} onClick={() => void ipc.launch("taskmgr.exe").catch(() => {})}>
      <span className="flex items-center gap-[7px] text-[0.82em] font-medium tabular-nums">
        {show !== "memory" && (
          <span className="flex items-center gap-[3px]">
            <span aria-hidden className="text-[0.85em] opacity-70">CPU</span>
            <span className="inline-block w-[3.1ch] text-right">{cpu}</span>
          </span>
        )}
        {show !== "cpu" && (
          <span className="flex items-center gap-[3px]">
            <span aria-hidden className="text-[0.85em] opacity-70">MEM</span>
            <span className="inline-block w-[3.1ch] text-right">{mem}</span>
          </span>
        )}
      </span>
    </Item>
  );
}

function Item(props: {
  children: ReactNode;
  label: string;
  pressed?: boolean;
  pad?: number;
  onClick?: (el: HTMLElement) => void;
  onContext?: (el: HTMLElement) => void;
  onWheel?: (deltaY: number) => void;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      className="group relative flex h-full items-center outline-none"
      style={{ paddingLeft: props.pad ?? `var(--bar-pad, ${PAD}px)`, paddingRight: props.pad ?? `var(--bar-pad, ${PAD}px)` }}
      onClick={(e) => props.onClick?.(e.currentTarget)}
      onWheel={props.onWheel ? (e) => props.onWheel!(e.deltaY) : undefined}
      onContextMenu={(e) => {
        e.preventDefault();
        props.onContext?.(e.currentTarget);
      }}
    >
      <span
        className={`pointer-events-none absolute inset-x-[1px] top-1/2 h-[22px] -translate-y-1/2 soft-6 transition-colors duration-100 ${
          props.pressed ? "bg-white/20" : "bg-white/0 group-hover:bg-white/[.13] group-active:bg-white/20"
        }`}
      />
      <span className="relative flex items-center leading-none">{props.children}</span>
    </button>
  );
}

/** The input language of the window in front ("ENG"), asked while it is shown;
 *  null: there is only one. */
function useLanguage(on: boolean, front: number | undefined): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return setName(null);
    let alive = true;
    const ask = () => void ipc.inputLanguage().then((v) => alive && setName(v)).catch(() => {});
    ask();
    const t = setInterval(ask, 2000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [on, front]);
  return name;
}

function Clock({ s, apart }: { s: Settings; /** The date and the time a little apart. */ apart?: boolean }) {
  const c = s.topbar.clock;
  const now = useClock(c.showSeconds);
  const [day, time] = useMemo(() => {
    const parts: string[] = [];
    if (c.showWeekday) parts.push(now.toLocaleDateString(undefined, { weekday: "short" }));
    if (c.showDate) parts.push(`${now.getDate()} ${now.toLocaleDateString(undefined, { month: "short" })}`);
    return [parts.join(" "), now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: c.showSeconds ? "2-digit" : undefined })];
  }, [now, c.showWeekday, c.showDate, c.showSeconds]);
  return (
    <Item label="Date and time, notifications" onClick={() => ipc.action("notifications")}>
      {apart ? (
        <span className="flex gap-[1.35em] whitespace-nowrap font-semibold tabular-nums">{day && <span>{day}</span>}<span>{time}</span></span>
      ) : (
        <span className="font-medium tabular-nums tracking-[-0.003em]">{[day, time].filter(Boolean).join(" ")}</span>
      )}
    </Item>
  );
}

/** Connected by cable (or by something other than Wi-Fi). */
const hasWired = (n: import("../lib/ipc").NetState) => n.connectivity !== "none" && !n.wifiConnected;

function netLabel(n: import("../lib/ipc").NetState) {
  if (n.wifiConnected) return `Wi-Fi: ${n.ssid}, ${n.signal}%`;
  if (n.connectivity === "none") return "Not connected";
  return n.connectivity === "internet" ? "Connected, internet access" : "Connected, no internet";
}
