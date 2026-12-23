// Shared hooks for shell views (top bar, dock, island).
import { useEffect, useRef, useState } from "react";
import { ipc, on, onOwn, type AudioState, type Brightness, type Foreground, type NetState, type PowerState, type PrivacyState, type RunningApp, type ViewMonitor } from "./ipc";

export function useMonitor(): ViewMonitor | null {
  const [m, setM] = useState<ViewMonitor | null>(null);
  useEffect(() => {
    ipc.monitor().then(setM);
    const un = on("displays-changed", () => ipc.monitor().then(setM));
    return () => void un.then((f) => f());
  }, []);
  return m;
}

export function useApps(): { apps: RunningApp[]; fg: Foreground | null } {
  const [apps, setApps] = useState<RunningApp[]>([]);
  const [fg, setFg] = useState<Foreground | null>(null);
  useEffect(() => {
    ipc.tracker().then(([a, f]) => {
      setApps(a);
      setFg(f);
    });
    const u1 = on<RunningApp[]>("apps-changed", setApps);
    const u2 = on<Foreground>("foreground-changed", setFg);
    return () => {
      u1.then((f) => f());
      u2.then((f) => f());
    };
  }, []);
  return { apps, fg };
}

export function usePower(): PowerState | null {
  const [p, setP] = useState<PowerState | null>(null);
  useEffect(() => {
    ipc.power().then(setP);
    const un = on<PowerState>("power-changed", setP);
    return () => void un.then((f) => f());
  }, []);
  return p;
}

/** Is somebody at the PC? Asked every 10 s while `on`, every 2 s once they have
 *  left, so that what moves by itself rests and wakes up again. */
export function useSomeone(on: boolean): boolean {
  const [there, setThere] = useState(true);
  useEffect(() => {
    if (!on) return;
    const look = () => void ipc.someoneThere().then((v) => setThere(v !== false), () => {});
    look();
    const t = window.setInterval(look, there ? 10_000 : 2000);
    return () => clearInterval(t);
  }, [on, there]);
  return there;
}

/** Current time, re-rendered exactly on the minute (or second) boundary. */
export function useClock(seconds: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let t = 0;
    const tick = () => {
      const d = new Date();
      setNow(d);
      const ms = seconds ? 1000 - d.getMilliseconds() : 60000 - (d.getSeconds() * 1000 + d.getMilliseconds());
      t = window.setTimeout(tick, ms + 5);
    };
    tick();
    // After sleep or a clock change the timer may be late: resync on wake.
    const un = on("power-changed", tick);
    return () => {
      clearTimeout(t);
      un.then((f) => f());
    };
  }, [seconds]);
  return now;
}

/** Which popup (opened by this window) is open, so its opener can show a pressed state. */
export function usePopupState() {
  const [open, setOpen] = useState<string | null>(null);
  const closedAt = useRef<{ kind: string; at: number } | null>(null);
  useEffect(() => {
    const un = onOwn<{ kind: string }>("popup-closed", ({ kind }) => {
      closedAt.current = { kind, at: performance.now() };
      setOpen((o) => (o === kind ? null : o));
    });
    return () => void un.then((f) => f());
  }, []);
  /** Open `kind` anchored at `el`, or do nothing if the same popup just closed
   *  because this very click took its focus (a click on the opener toggles). */
  const toggle = (kind: string, el: HTMLElement, data: unknown = null, offset: [number, number] = [0, 0]) => {
    const c = closedAt.current;
    if (c && c.kind === kind && performance.now() - c.at < 250) return;
    const r = el.getBoundingClientRect();
    // In the top bar the anchor reaches down to the bar's bottom edge, so the
    // gap below it is measured from the bar, not from the icon.
    const bar = el.closest("[data-bar]")?.getBoundingClientRect();
    const h = bar ? bar.bottom - r.top : r.height;
    setOpen(kind);
    ipc.popupOpen(kind, [r.left + offset[0], r.top + offset[1], r.width, h], data);
  };
  return { open, toggle };
}

export function useAudio(): AudioState | null {
  const [a, setA] = useState<AudioState | null>(null);
  useEffect(() => {
    ipc.audio().then(setA);
    const un = on<AudioState>("audio-changed", setA);
    return () => void un.then((f) => f());
  }, []);
  return a;
}

/** A slider's own value while it moves: answers that are still on their way
 *  would pull it back. A moment after the last move the real one counts again. */
export function useHeld(real: number, send: (v: number) => void, ms = 500): [number, (v: number) => void] {
  const [own, setOwn] = useState<number | null>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [
    own ?? real,
    (v) => {
      setOwn(v);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setOwn(null), ms);
      send(v);
    },
  ];
}

/** Never darker than this (brightness.rs `LEAST`). */
const LEAST = 10;
/** The brightness of the display this window is on. Displays do not tell when
 *  it changes elsewhere (their buttons, the keyboard), so it is read again now
 *  and then while a slider is on screen. Looking never changes it. */
export function useBrightness(): { state: Brightness | null | undefined; value: number; set: (v: number) => void } {
  const [state, setState] = useState<Brightness | null | undefined>(undefined);
  const display = useRef("");
  const moved = useRef(-Infinity);
  useEffect(() => {
    let gone = false;
    const look = () =>
      ipc.brightness().then((b) => {
        if (gone || performance.now() - moved.current < 2500) return;
        display.current = b?.display ?? "";
        setState(b);
      }, () => gone || setState(null));
    void look();
    const t = window.setInterval(() => document.visibilityState === "visible" && void look(), 5000);
    const un = on<Brightness>("brightness-changed", (b) => b.display === display.current && setState(b));
    return () => {
      gone = true;
      clearInterval(t);
      void un.then((f) => f());
    };
  }, []);
  const [value, set] = useHeld((state?.percent ?? 0) / 100, (v) => {
    moved.current = performance.now();
    void ipc.brightnessSet(Math.round(v * 100)).catch(() => {});
  }, 2500);
  return { state, value, set: (v) => state?.percent != null && set(Math.max(LEAST / 100, v)) };
}

/** 0..3 waves for a volume level, like the system tray icon. */
export const volumeWaves = (a: AudioState) => (a.muted || a.level <= 0.001 ? 0 : a.level < 0.34 ? 1 : a.level < 0.67 ? 2 : 3);

export function useNet(): NetState | null {
  const [n, setN] = useState<NetState | null>(null);
  useEffect(() => {
    ipc.net().then(setN);
    const un = on<NetState>("net-changed", setN);
    return () => void un.then((f) => f());
  }, []);
  return n;
}

export const wifiBars = (signal: number) => (signal > 66 ? 3 : signal > 33 ? 2 : signal > 0 ? 1 : 0);

/** Apps using the microphone, camera or location right now (privacy.rs). */
export function usePrivacy(): PrivacyState | null {
  const [p, setP] = useState<PrivacyState | null>(null);
  useEffect(() => {
    ipc.privacy().then(setP);
    const un = on<PrivacyState>("privacy-changed", setP);
    return () => void un.then((f) => f());
  }, []);
  return p;
}
