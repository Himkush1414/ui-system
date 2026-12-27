// The Window Bar: no bar behind it, the open apps as tabs beside the Windows
// sign, white signs at the right. While it is being arranged every tab and sign
// can be dragged along it, and a sign taken away; nothing is pressed by it.
import { EASE } from "../../lib/motion";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ipc, type Foreground, type RunningApp } from "../../lib/ipc";
import { BAR_ITEMS, barItems, inOrder, put, tabRoom } from "../../lib/barItems";
import { useIcon } from "../../lib/icons";
import { setOverride, type Settings, type StatusItem } from "../../lib/settings";
import { Icon } from "./Icon";

const ring = "outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]";
type Order = { tabs: string[]; left: StatusItem[]; right: StatusItem[] };
type Held = { id: string; tab: boolean; pointer: number; grab: number; x: number };

type Props = {
  s: Settings; width: number; h: number; dark: boolean;
  /** The Windows sign and our own, which stay where they are. */
  start: ReactNode; extra: ReactNode;
  apps: RunningApp[]; fg: Foreground | null;
  /** The signs that have something to show now, and how each is drawn. */
  items: StatusItem[]; one: (id: StatusItem) => ReactNode;
  edit: boolean; onDone: () => void; onAdd: (el: HTMLElement) => void;
  onTabMenu: (el: HTMLElement, a: RunningApp) => void;
  /** From the middle to where the notch ends, with a gap; 0: no notch. */
  clear: number;
  /** Where the quiet middle begins and ends. */
  onMiddle: (from: number, to: number) => void;
};

export function BarWindow({ s, width, h, dark, start, extra, apps, fg, items, one, edit, onDone, onAdd, onTabMenu, clear, onMiddle }: Props) {
  const b = s.topbar;
  const reduce = s.animations.reduceMotion;
  const byKey = useMemo(() => new Map(apps.filter((a) => a.windows.length).map((a) => [a.key, a])), [apps]);
  const saved: Order = useMemo(() => {
    const left = items.filter((i) => b.window.left.includes(i));
    return { tabs: b.window.tabs ? inOrder([...byKey.keys()], b.window.order) : [], left, right: items.filter((i) => !left.includes(i)) };
  }, [items.join(), b.window, byKey]);
  // As it is dragged; the settings follow when it is let go.
  const [draft, setDraft] = useState<Order | null>(null);
  useEffect(() => setDraft(null), [saved]);
  const now = draft ?? saved;

  const row = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const held = useRef<Held | null>(null);
  const [lifted, setLifted] = useState<string | null>(null);
  const was = useRef(new Map<string, number>());

  // Room for the tabs: up to the notch, or up to the signs at the right.
  const leftGroup = useRef<HTMLDivElement>(null);
  const rightGroup = useRef<HTMLDivElement>(null);
  const tabsAt = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(width * 0.3);
  /** Room beside every sign: less of it where a notch with a song would cover one. */
  const [pad, setPad] = useState(9.5);
  /** So many of the signs at the right stand at the left: no room beside the notch. */
  const [over, setOver] = useState(0);
  /** Each sign's width with the least room beside it. */
  const lean = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const [l, t, r] = [leftGroup.current, tabsAt.current, rightGroup.current];
    if (!l || !t || !r) return;
    const end = Math.min(r.offsetLeft - 60, clear ? width / 2 - clear : width);
    const next = Math.max(0, Math.floor(end - t.offsetLeft - l.offsetWidth - (edit ? 156 : 0)));
    if (Math.abs(next - room) > 2) setRoom(next);
    const signs = now.right.length + r.querySelectorAll("button").length - r.querySelectorAll("[data-piece] button").length;
    const wide = r.offsetWidth + (9.5 - pad) * 2 * signs;
    const most = clear ? width / 2 - Math.max(214, clear) : width * 0.6;
    const want = Math.max(5, Math.min(9.5, 9.5 - Math.ceil(Math.max(0, wide - most) / signs) / 2));
    if (Math.abs(want - pad) > 0.4) setPad(want);
    let [all, shown] = [0, 0];
    for (const id of now.right) {
      const el = els.current.get(id);
      if (!el) {
        lean.current.delete(id);
        continue;
      }
      const slim = (2 * (pad - 5)) * el.querySelectorAll("button").length;
      lean.current.set(id, el.offsetWidth - slim);
      all += el.offsetWidth - slim;
      if (r.contains(el)) shown += el.offsetWidth;
    }
    // What always stays at the right (our own sign) counts too.
    all += r.offsetWidth - shown;
    let away = 0;
    for (; clear && all > most && away < now.right.length - 1; away++) all -= lean.current.get(now.right[away]) ?? 0;
    if (away !== over) setOver(away);
    onMiddle(l.offsetLeft + l.offsetWidth, r.offsetLeft);
  });
  const fit = tabRoom(now.tabs.length, room);
  // The one in front is always there.
  const front = apps.find((a) => a.windows.some((w) => w.hwnd === fg?.hwnd))?.key;
  const cut = fit.shown < now.tabs.length;
  const tabs = cut ? now.tabs.filter((k, i) => i < fit.shown - 1 || k === front || (i === fit.shown - 1 && !now.tabs.slice(fit.shown).includes(front ?? ""))) : now.tabs;

  // Whatever changed places glides there; the one held stays under the pointer.
  useLayoutEffect(() => {
    const next = new Map<string, number>();
    for (const [id, el] of els.current) {
      const x = el.offsetLeft;
      next.set(id, x);
      const D = held.current;
      if (D?.id === id) {
        el.style.transform = `translateX(${D.x - D.grab - x}px) scale(1.08)`;
        continue;
      }
      const before = was.current.get(id);
      if (before !== undefined && Math.abs(before - x) > 1 && !reduce && (D || edit)) el.animate([{ transform: `translateX(${before - x}px)` }, { transform: "none" }], { duration: 190, easing: EASE.move });
    }
    was.current = next;
  });

  const down = (e: PointerEvent<HTMLElement>, id: string, tab: boolean) => {
    if (!edit || e.button !== 0) return;
    // By the bar: a sign that changes sides is a new element.
    row.current?.setPointerCapture(e.pointerId);
    held.current = { id, tab, pointer: e.pointerId, grab: e.clientX - e.currentTarget.offsetLeft, x: e.clientX };
    setLifted(id);
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const D = held.current;
    if (!D || e.pointerId !== D.pointer) return;
    D.x = e.clientX;
    const el = els.current.get(D.id);
    if (!el) return;
    el.style.transform = `translateX(${D.x - D.grab - el.offsetLeft}px) scale(1.08)`;
    const mid = D.x - D.grab + el.offsetWidth / 2;
    const place = (ids: string[], pre: string) => ids.filter((k) => pre + k !== D.id).filter((k) => {
      const o = els.current.get(pre + k);
      return !!o && o.offsetLeft + o.offsetWidth / 2 < mid;
    }).length;
    if (D.tab) {
      const key = D.id.slice(4);
      const next = put(now.tabs, key, place(now.tabs, "tab:"));
      if (next.join("\n") !== now.tabs.join("\n")) setDraft({ ...now, tabs: next });
      return;
    }
    const id = D.id as StatusItem;
    const toLeft = mid < width / 2;
    const [from, other] = toLeft ? [now.left, now.right] : [now.right, now.left];
    const next = put(from, id, place(from, ""));
    if (next.join() === from.join() && !other.includes(id)) return;
    const rest = other.filter((x) => x !== id);
    setDraft({ ...now, left: toLeft ? next : rest, right: toLeft ? rest : next });
  };
  /** Kept: this order, and the signs that are chosen but have nothing to show now. */
  const keep = (o: Order) => {
    const shown = [...o.left, ...o.right];
    const away = barItems(b).filter((i) => !items.includes(i));
    void setOverride(["topbar", "window"], { items: [...away, ...shown], left: [...b.window.left.filter((i) => away.includes(i)), ...o.left], order: inOrder(o.tabs, o.tabs) });
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    const D = held.current;
    if (!D || e.pointerId !== D.pointer) return;
    held.current = null;
    setLifted(null);
    const el = els.current.get(D.id);
    if (el) {
      const from = el.style.transform;
      el.style.transform = "";
      if (!reduce) el.animate([{ transform: from }, { transform: "none" }], { duration: 170, easing: EASE.move });
    }
    if (e.type !== "pointerup") return setDraft(null);
    if (draft) keep(draft);
  };
  const remove = (id: StatusItem) => {
    const o = { ...now, left: now.left.filter((x) => x !== id), right: now.right.filter((x) => x !== id) };
    setDraft(o);
    keep(o);
  };

  /** Something that can be moved. */
  const piece = (id: string, tab: boolean, name: string, inner: ReactNode) => (
    <span
      key={id}
      ref={(el) => void (el ? els.current.set(id, el) : els.current.delete(id))}
      data-piece={id}
      title={edit ? `Drag ${name}` : undefined}
      onPointerDown={(e) => down(e, id, tab)}
      className={`relative flex h-full shrink-0 items-center ${edit ? "touch-none cursor-grab active:cursor-grabbing" : ""}`}
      style={{ zIndex: lifted === id ? 3 : undefined }}
    >
      {edit && <span aria-hidden className="absolute inset-x-[2px] inset-y-[3px] soft-8 transition-[background] duration-150" style={{ background: lifted === id ? "var(--uis-accent-fill)" : dark ? "rgba(255,255,255,.14)" : "rgba(0,0,0,.08)", boxShadow: lifted === id ? "var(--lift-2)" : "inset 0 0 0 var(--hair) rgba(255,255,255,.28)" }} />}
      <span className="relative flex h-full items-center" inert={edit}>{inner}</span>
      {edit && !tab && (
        <button type="button" aria-label={`Take ${name} off the bar`} title="Take away" onPointerDown={(e) => e.stopPropagation()} onClick={() => remove(id as StatusItem)} className={`absolute left-[-4px] top-[0px] flex size-[13px] cursor-default items-center justify-center rounded-full bg-[#2c2f37] text-white shadow-[inset_0_0_0_var(--hair)_rgba(255,255,255,.45)] hover:bg-[#d6453d] ${ring}`}>
          <Icon name="minus" size={9} />
        </button>
      )}
    </span>
  );
  const sign = (id: StatusItem) => {
    const inner = one(id);
    return inner && piece(id, false, BAR_ITEMS.find((x) => x.id === id)?.name ?? id, inner);
  };
  return (
    <div ref={row} data-window-bar data-edit={edit || undefined} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="flex h-full min-w-0 flex-1 items-center" style={{ ["--bar-pad" as string]: `${pad}px` }}>
      {start}
      <div ref={tabsAt} role="group" aria-label="Open apps" className="flex h-full items-center" style={{ marginLeft: 5 }}>
        {tabs.map((k) => {
          const a = byKey.get(k);
          if (!a) return null;
          const named = fit.names === "all" || k === front;
          return piece(`tab:${k}`, true, a.name, <Tab a={a} front={k === front} named={named} most={fit.width} h={h} dark={dark} fgHwnd={fg?.hwnd ?? null} onMenu={(el) => onTabMenu(el, a)} />);
        })}
        {cut && (
          <button type="button" aria-label={`${now.tabs.length - tabs.length} more open apps`} title="All windows" onClick={() => void ipc.action("task-view")} className={`flex h-[22px] items-center soft-8 px-[7px] text-[.88em] font-semibold tabular-nums hover:bg-white/[.14] ${ring}`}>+{now.tabs.length - tabs.length}</button>
        )}
      </div>
      <div ref={leftGroup} className="flex h-full items-center">{now.left.map(sign)}{!edit && now.right.slice(0, over).map(sign)}</div>
      {/* Not at the right: a notch would lie over them. */}
      {edit && (
        <span className="ml-[14px] flex shrink-0 items-center gap-[6px]">
          <button type="button" onClick={(e) => onAdd(e.currentTarget)} className={`flex h-[22px] items-center gap-[4px] soft-8 px-[9px] text-[12.5px] font-medium ${dark ? "bg-white/[.16] hover:bg-white/25" : "bg-black/[.1] hover:bg-black/[.16]"} ${ring}`}><Icon name="plus" size={12} />Signs</button>
          <button type="button" onClick={onDone} className={`h-[22px] soft-8 bg-[var(--uis-accent-fill)] px-[11px] text-[12.5px] font-semibold text-white hover:brightness-110 ${ring}`}>Done</button>
        </span>
      )}
      <div className="flex-1" />
      <div ref={rightGroup} className="flex h-full items-center">
        {extra}
        {now.right.slice(edit ? 0 : over).map(sign)}
      </div>
    </div>
  );
}

function Tab({ a, front, named, most, h, dark, fgHwnd, onMenu }: { a: RunningApp; front: boolean; named: boolean; most: number; h: number; dark: boolean; fgHwnd: number | null; onMenu: (el: HTMLElement) => void }) {
  const packaged = !!a.aumid && (a.aumid.includes("!") || a.aumid.includes("_crx_"));
  const src = useIcon(packaged ? a.aumid! : (a.exe ?? a.key));
  const press = () => {
    const here = a.windows.filter((w) => w.onCurrentDesktop);
    if (a.windows.some((w) => w.hwnd === fgHwnd)) return here.filter((w) => !w.minimized).forEach((w) => void ipc.minimize(w.hwnd));
    void ipc.activate((here[0] ?? a.windows[0]).hwnd);
  };
  return (
    <button
      type="button"
      aria-label={a.name}
      aria-pressed={front}
      title={a.name}
      onClick={press}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(e.currentTarget);
      }}
      className={`group flex h-full items-center px-[2px] ${ring}`}
    >
      <span className={`flex items-center gap-[6px] soft-8 px-[7px] transition-colors duration-100 ${front ? (dark ? "bg-white/[.2]" : "bg-black/[.12]") : dark ? "group-hover:bg-white/[.12]" : "group-hover:bg-black/[.07]"}`} style={{ height: Math.min(24, h - 6), maxWidth: named ? most - 4 : undefined }}>
        {src ? <img src={src} alt="" width={16} height={16} draggable={false} className="size-[16px] shrink-0" /> : <span className="size-[16px] shrink-0 soft-4 bg-white/25" />}
        {named && <span className={`truncate leading-[1.3] ${front ? "font-bold" : "font-medium"}`}>{a.name}</span>}
      </span>
    </button>
  );
}

/** Which signs the bar has: opened with "Signs" while it is arranged. */
export function BarItemsPanel({ s, dark }: { s: Settings; dark: boolean }) {
  const on = barItems(s.topbar);
  const flip = (id: StatusItem) => void setOverride(["topbar", "window", "items"], on.includes(id) ? on.filter((x) => x !== id) : [...on.filter((x) => x !== "clock"), id, ...on.filter((x) => x === "clock")]);
  return (
    <div role="dialog" aria-label="Signs in the top bar" className="w-[246px] p-[7px]">
      {BAR_ITEMS.map((x) => (
        <button key={x.id} type="button" role="switch" aria-checked={on.includes(x.id)} onClick={() => flip(x.id)} className={`flex h-[29px] w-full items-center gap-[10px] rounded-[var(--uis-row-r,6px)] px-[9px] text-left ${dark ? "hover:bg-white/10" : "hover:bg-black/[.06]"} ${ring}`}>
          <Icon name={x.icon} size={16} />
          <span className="flex-1">{x.name}</span>
          {on.includes(x.id) && <Icon name="check" size={14} />}
        </button>
      ))}
    </div>
  );
}
