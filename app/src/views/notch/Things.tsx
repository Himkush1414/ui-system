// Clipboard history, the file shelf and quick launch: things to pick up,
// put back and drag into other apps.
import { useEffect, useMemo, useRef, useState } from "react";
import { ipc, onOwn, type ClipCard, type ClipView, type FileInfo } from "../../lib/ipc";
import { filtersFor, kindOfFile, kindOfText, kindsOfCard, passes, type Filter, type Kind } from "../../lib/kinds";
import { age } from "../../lib/notch";
import { setOverride, useLive } from "../../lib/settings";
import { useClock } from "../../lib/shellHooks";
import { Icon, type IconName } from "../parts/Icon";
import { AppIcon, Chip, Empty, Field, RoundButton, Solid, ring, soft, softer, useDragOut, useHost, useKept, useStrip } from "./ui";

export function useClip(): ClipView | null {
  const [v, setV] = useState<ClipView | null>(null);
  useEffect(() => {
    void ipc.clip().then(setV).catch(() => {});
    const un = onOwn<ClipView>("clip-changed", setV);
    return () => void un.then((f) => f());
  }, []);
  return v;
}

const SIGN: Record<ClipCard["kind"], IconName> = { text: "text", link: "link", image: "image", files: "file" };
const base = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export function ClipboardPage() {
  const view = useClip();
  const now = useClock(false).getTime();
  const [kind, setKind] = useState<Filter>("all");
  const [find, setFind] = useState("");
  const [mode, setMode] = useState<"" | "find" | "write" | "clear">("");
  const [text, setText] = useState("");
  const [copied, setCopied] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const strip = useStrip();
  useEffect(() => {
    if (copied === null) return;
    const t = window.setTimeout(() => setCopied(null), 1100);
    return () => clearTimeout(t);
  }, [copied]);
  if (!view) return null;
  if (!view.on)
    return (
      <Empty icon="clipboard" title="Clipboard history is off" action={<Solid onClick={() => setOverride(["notch", "clipboard", "on"], true)}>Turn it on</Solid>}>
        Keeps your last copies to use again or drag into an app. In memory only, never sent anywhere; what password managers mark as private is never recorded.
      </Empty>
    );
  const q = find.trim().toLowerCase();
  const items = view.items.filter((c) => passes(kind, kindsOfCard(c)) && (!q || c.text.toLowerCase().includes(q) || c.files.some((f) => base(f).toLowerCase().includes(q))));
  const run = (p: Promise<unknown>) => void p.then(() => setError(null)).catch((e) => setError(String(e)));
  const add = () => {
    if (!text.trim()) return;
    run(
      ipc.clipAdd(text).then(() => {
        setText("");
        setMode("");
      }),
    );
  };
  return (
    <div className="flex h-full flex-col gap-[9px]">
      <div className="flex h-[32px] shrink-0 items-center gap-[4px]">
        {mode === "find" ? (
          <Field value={find} onChange={setFind} icon="search" placeholder="Search your copies" focus />
        ) : mode === "write" ? (
          <Field value={text} onChange={setText} onEnter={add} icon="snippet" placeholder="A snippet to keep, then Enter" focus />
        ) : mode === "clear" ? (
          <span className="flex flex-1 items-center gap-[6px] pl-[4px] text-[12.5px]">
            Clear the history? Your snippets stay.
            <Chip
              on
              onClick={() => {
                run(ipc.clipDo("clear"));
                setMode("");
              }}
            >
              Clear
            </Chip>
            <Chip onClick={() => setMode("")}>Keep</Chip>
          </span>
        ) : (
          <>
            <Filters kinds={view.items.map(kindsOfCard)} value={kind} onChange={setKind} />
            <span className="min-w-0 max-w-[40%] truncate pl-[6px] text-[11.5px] text-[var(--n-accent)]">{error ?? strip.error ?? (view.paused ? "Paused" : "")}</span>
          </>
        )}
        {mode === "find" || mode === "write" ? (
          <RoundButton
            icon="close"
            label="Close"
            size={28}
            onClick={() => {
              setMode("");
              setFind("");
            }}
          />
        ) : (
          mode === "" && (
            <>
              <RoundButton icon="search" label="Search" size={28} onClick={() => setMode("find")} />
              <RoundButton icon="plus" label="Write a snippet" size={28} onClick={() => setMode("write")} />
              <RoundButton icon={view.paused ? "play" : "pause"} label={view.paused ? "Record again" : "Pause the history"} size={28} on={view.paused} onClick={() => run(ipc.clipDo("pause"))} />
              <RoundButton icon="trash" label="Clear the history" size={28} disabled={!view.items.some((i) => !i.own)} onClick={() => setMode("clear")} />
            </>
          )
        )}
      </div>
      {items.length === 0 ? (
        <Empty icon="clipboard" title={view.items.length ? "Nothing like that" : "Nothing copied yet"}>
          {view.items.length ? undefined : "Copy text, a picture or files in any app. Click a card to copy it back, or drag it into an app."}
        </Empty>
      ) : (
        <div {...strip.list} className="uis-scroll-x flex min-h-0 flex-1 gap-[9px] overflow-x-auto pb-[4px]">
          {items.map((c) => (
            <div key={c.id} className={`group relative flex w-[146px] shrink-0 flex-col overflow-hidden soft-13 ${soft}`} {...strip.item(c.id, () => ({ clip: c.id }), () => (c.kind === "image" ? { image: c.thumb, icon: undefined, text: "Picture" } : c.kind === "files" ? { icon: c.files[0], text: base(c.files[0] ?? "Files"), count: c.count } : { text: c.text }))}>
              <button type="button" aria-label={`Copy ${c.kind === "image" ? "the picture" : c.kind === "files" ? base(c.files[0] ?? "files") : c.text.slice(0, 60)}`} onClick={() => run(ipc.clipDo("copy", c.id).then(() => setCopied(c.id)))} className={`min-h-0 flex-1 cursor-default overflow-hidden soft-13 text-left ${ring}`}>
                <Preview c={c} />
              </button>
              <div className="flex h-[27px] shrink-0 items-center gap-[5px] pl-[10px] pr-[3px] text-[11.5px]">
                {copied === c.id ? (
                  <span className="flex flex-1 items-center gap-[4px] text-[var(--n-accent)]">
                    <Icon name="check" size={13} fill /> Copied
                  </span>
                ) : (
                  <span className="flex min-w-0 flex-1 items-center gap-[5px] opacity-70">
                    <Icon name={c.own ? "snippet" : SIGN[c.kind]} size={13} />
                    <span className="truncate">{c.own ? "Snippet" : age(c.at, now)}</span>
                  </span>
                )}
                {!c.own && <RoundButton icon="pin" label={c.pinned ? "Unpin" : "Pin"} size={23} iconSize={13} on={c.pinned} onClick={() => run(ipc.clipDo("pin", c.id))} />}
                <RoundButton icon="close" label="Delete" size={23} iconSize={12} onClick={() => run(ipc.clipDo("delete", c.id))} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Preview({ c }: { c: ClipCard }) {
  if (c.kind === "image")
    return c.thumb ? <img src={c.thumb} alt="" draggable={false} className="block size-full object-cover" /> : <span className="flex size-full items-center justify-center text-[11.5px] opacity-70">Too large to show</span>;
  if (c.kind === "files")
    return (
      <span className="flex size-full flex-col items-center justify-center gap-[6px] px-[9px]">
        <AppIcon source={c.files[0]} size={38} />
        <span className="line-clamp-2 break-all text-center text-[11.5px] leading-[1.3]">{base(c.files[0])}</span>
        {c.count > 1 && <span className="text-[11.5px] opacity-70">and {c.count - 1} more</span>}
      </span>
    );
  return <span className={`block size-full whitespace-pre-wrap break-words px-[10px] pt-[9px] text-[11.5px] leading-[1.42] ${c.kind === "link" ? "text-[var(--n-accent)]" : ""}`}>{c.text.trim()}</span>;
}

// --------------------------------------------------------------- the shelf

/** A file's place, or a text put there. */
type Held = string | { text: string; at: number };
const isHeld = (v: unknown): v is Held[] => Array.isArray(v) && v.every((p) => typeof p === "string" || (p && typeof p.text === "string" && typeof p.at === "number"));
const same = (a: Held, b: Held) => (typeof a === "string" || typeof b === "string" ? a === b : a.text === b.text);
const putOn = (now: Held[], more: Held[]) => [...more, ...now.filter((n) => !more.some((m) => same(n, m)))].slice(0, 100);
const size = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(1)} GB`);

/** All, Photos, Videos, Docs, Text, and what else there is. */
function Filters({ kinds, value, onChange }: { kinds: Kind[][]; value: Filter; onChange: (f: Filter) => void }) {
  const strip = useStrip();
  const all = filtersFor(kinds);
  // The last link is gone, and its filter with it: back to everything.
  useEffect(() => {
    if (!all.some(([f]) => f === value)) onChange("all");
  });
  return (
    <span {...strip.list} role="group" aria-label="Show" className="uis-scroll-x flex min-w-0 flex-1 items-center overflow-x-auto">
      {all.map(([f, name]) => (
        <Chip key={f} on={value === f} onClick={() => onChange(f)}>
          {name}
        </Chip>
      ))}
    </span>
  );
}

/** Files and texts to hold for a moment. Of files only their places are kept:
 *  they are never copied, moved or deleted by us. */
export function ShelfPage({ over }: { over: boolean }) {
  const [held, save] = useKept<Held[]>("shelf", [], isHeld);
  const [files, setFiles] = useState<FileInfo[] | null>(null);
  const [moves, setMoves] = useState(false);
  const [show, setShow] = useState<Filter>("all");
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { hold, reduce } = useHost();
  const drag = useDragOut();
  const paths = useMemo(() => held.filter((h) => typeof h === "string"), [held]);
  useEffect(() => void ipc.filesInfo(paths).then(setFiles).catch(() => setFiles([])), [paths]);
  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);
  const add = (more: Held[]) => more.length && save(putOn(held, more));
  const choose = () => {
    hold(true);
    void ipc.shelfChoose().then(add).catch((e) => setError(String(e))).finally(() => hold(false));
  };
  const paste = () =>
    void ipc
      .shelfPaste()
      .then((p) => add(p.files ?? (p.text ? [{ text: p.text, at: Date.now() }] : [])))
      .catch((e) => setError(String(e)));
  const write = () => {
    if (text.trim()) add([{ text: text.trim(), at: Date.now() }]);
    setText("");
    setWriting(false);
  };
  const field = (
    <span className="flex w-full min-w-0 items-center gap-[6px]">
      <Field value={text} onChange={setText} onEnter={write} icon="text" placeholder="A text to hold, then Enter" focus />
      <RoundButton icon="close" label="Close" size={28} onClick={() => setWriting(false)} />
    </span>
  );
  if (!held.length)
    return (
      <div className={`flex h-full flex-col items-center justify-center gap-[12px] soft-20 border-2 border-dashed px-[24px] transition-colors duration-150 ${over ? "border-[var(--n-accent)] bg-[color-mix(in_srgb,var(--n-accent)_16%,transparent)]" : "border-[color-mix(in_srgb,currentColor_26%,transparent)]"}`}>
        <span className={`transition-transform duration-200 ${over ? "scale-[1.15] text-[var(--n-accent)]" : "opacity-75"}`}>
          <Icon name="shelf" size={36} fill={over} />
        </span>
        <span className="text-center">
          <span className="block text-[17px] font-semibold">Drop here</span>
          <span className="mt-[3px] block text-[12.5px] opacity-75">{error ?? "Held here until you drag them where you need them. Files stay where they are."}</span>
        </span>
        {writing ? (
          <span className="flex w-full max-w-[380px]">{field}</span>
        ) : (
          <span className="flex items-center gap-[8px]">
            <Way icon="folder" label="Choose files" onClick={choose} />
            <Way icon="clipboard" label="Paste" onClick={paste} />
            <Way icon="text" label="Add text" onClick={() => setWriting(true)} />
          </span>
        )}
      </div>
    );
  const info = new Map((files ?? []).map((f) => [f.path, f]));
  // Files that were moved away leave the shelf with the next look.
  const cards = held.flatMap((h): { h: Held; key: string; kinds: Kind[]; f: FileInfo | null }[] => {
    if (typeof h !== "string") return [{ h, key: `t${h.at}`, kinds: [kindOfText(h.text)], f: null }];
    const f = info.get(h);
    return f ? [{ h, key: h, kinds: [kindOfFile(f.path, f.kind, f.folder)], f }] : [];
  });
  const gone = files ? paths.length - files.length : 0;
  const shown = cards.filter((c) => passes(show, c.kinds));
  const there = shown.flatMap((c) => (c.f ? [c.f.path] : []));
  const note = error ?? drag.error ?? (gone > 0 ? `${gone} not found` : "");
  return (
    <div className="relative h-full">
      {/* Over the cards, which stay where they are: nothing jumps when the drag
          leaves again, and what is dropped is there when the zone goes. */}
      <div data-zone={over ? "over" : undefined} aria-hidden={!over} className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-[10px] soft-20 border-2 border-dashed border-[var(--n-accent)] bg-[color-mix(in_srgb,var(--n-accent)_16%,transparent)] transition-[opacity,visibility] duration-150 ${over ? "" : "invisible opacity-0"}`}>
        <span className={`text-[var(--n-accent)] transition-transform duration-200 ${over && !reduce ? "scale-[1.15]" : ""}`}><Icon name="shelf" size={36} fill /></span>
        <span className="text-[17px] font-semibold">Drop here</span>
      </div>
    <div className={`flex h-full flex-col gap-[8px] transition-opacity duration-150 ${over ? "opacity-15" : ""}`}>
      <div className="flex h-[32px] shrink-0 items-center gap-[4px]">
        {writing ? (
          field
        ) : (
          <>
            <Filters kinds={cards.map((c) => c.kinds)} value={show} onChange={setShow} />
            {note && <span className="max-w-[30%] shrink-0 truncate text-[11.5px] text-[var(--n-accent)]">{note}</span>}
            <RoundButton icon="folder" label="Choose files" size={28} onClick={choose} />
            <RoundButton icon="clipboard" label="Paste" size={28} onClick={paste} />
            <RoundButton icon="text" label="Add text" size={28} onClick={() => setWriting(true)} />
            <span className={`ml-[2px] flex shrink-0 rounded-full p-[2px] ${soft}`} role="radiogroup" aria-label="Dragging files out">
              {[false, true].map((m) => (
                <button key={String(m)} type="button" role="radio" aria-checked={moves === m} title={m ? "Dragging out moves the file" : "Dragging out copies the file"} onClick={() => setMoves(m)} className={`h-[22px] rounded-full px-[9px] text-[11.5px] font-medium ${ring} ${moves === m ? "bg-[color-mix(in_srgb,currentColor_22%,transparent)]" : "opacity-70"}`}>
                  {m ? "Move" : "Copy"}
                </button>
              ))}
            </span>
            {there.length > 1 && (
              <span {...drag.start(() => ({ paths: there, moves }), () => ({ icon: there[0], text: base(there[0]), count: there.length }))} title="Drag all these files" aria-label="Drag all these files" className={`flex size-[28px] shrink-0 cursor-grab items-center justify-center rounded-full ${softer}`}>
                <Icon name="grip" size={15} />
              </span>
            )}
            <RoundButton icon="trash" label="Clear the shelf (the files stay where they are)" size={28} onClick={() => save([])} />
          </>
        )}
      </div>
      {!shown.length && files && <Empty icon="shelf" title="Nothing like that on the shelf" />}
      <div className="uis-scroll grid min-h-0 flex-1 auto-rows-[78px] grid-cols-[repeat(auto-fill,minmax(94px,1fr))] gap-[7px] overflow-y-auto">
        {shown.map(({ h, key, f }) => (
          <div
            key={key}
            className={`group relative flex flex-col items-center justify-center overflow-hidden soft-13 px-[6px] ${soft} ${softer} ${f ? "" : "col-span-2"}`}
            {...drag.start(() => (typeof h === "string" ? { paths: [h], moves } : { text: h.text }), () => (typeof h === "string" ? { icon: h, text: f?.name ?? base(h) } : { text: h.text }))}
            title={f ? `${f.name}${f.folder ? "" : `, ${size(f.size)}`}` : undefined}
          >
            {f ? (
              <button type="button" aria-label={`Open ${f.name}`} onDoubleClick={() => void ipc.launch(f.path).catch(() => {})} className={`flex w-full cursor-default flex-col items-center gap-[5px] soft-10 ${ring}`}>
                <AppIcon source={f.path} size={34} />
                <span className="w-full truncate text-center text-[11.5px]">{f.name}</span>
              </button>
            ) : (
              <span className="line-clamp-4 w-full whitespace-pre-wrap break-words px-[4px] text-[11.5px] leading-[1.4]">{typeof h === "string" ? h : h.text}</span>
            )}
            <span className="absolute right-[1px] top-[1px] opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
              <RoundButton icon="close" label={f ? `Take ${f.name} off the shelf` : "Take this text off the shelf"} size={22} iconSize={12} onClick={() => save(held.filter((x) => x !== h))} />
            </span>
          </div>
        ))}
      </div>
    </div>
    </div>
  );
}

function Way({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`flex h-[32px] items-center gap-[7px] whitespace-nowrap rounded-full px-[14px] text-[12.5px] font-medium transition-transform active:scale-[.96] ${soft} ${softer} ${ring}`}>
      <Icon name={icon} size={16} /> {label}
    </button>
  );
}

/** Add files to the shelf, from any page of the notch. */
export function useShelfDrop(enabled: boolean, onOver: (over: boolean) => void) {
  const { hold } = useHost();
  const paths = useKept<Held[]>("shelf", [], isHeld);
  const latest = useRef(paths);
  latest.current = paths;
  const back = useRef({ hold, onOver });
  back.current = { hold, onOver };
  useEffect(() => {
    if (!enabled) return;
    const over = (v: boolean) => {
      back.current.hold(v);
      back.current.onOver(v);
    };
    const got = (files: string[], text?: string | null) => {
      const [now, save] = latest.current;
      const more: Held[] = [...files, ...(text ? [{ text, at: Date.now() }] : [])];
      if (more.length) save(putOn(now, more), true);
      over(false);
      ipc.orbNote(more.length > 0);
    };
    const uns = [
      // The notch's own drop target (drops.rs), there while something is dragged near.
      onOwn<boolean>("drop-over", over),
      onOwn<{ files: string[]; text: string | null }>("drop-got", (g) => got(g.files, g.text)),
      // And what the web view tells, should a drop reach it.
      onOwn<{ paths: string[] }>("tauri://drag-enter", (e) => e.paths?.length && over(true)),
      onOwn("tauri://drag-leave", () => over(false)),
      onOwn<{ paths: string[] }>("tauri://drag-drop", (e) => got(e.paths ?? [])),
    ];
    return () => uns.forEach((u) => void u.then((f) => f()));
  }, [enabled]);
}

// ------------------------------------------------------------ quick launch

type Link = { url: string; name: string };
const isLinks = (v: unknown): v is Link[] => Array.isArray(v) && v.every((l) => l && typeof l.url === "string" && typeof l.name === "string");
/** "example.org" or a whole address; only web pages. */
export function toLink(text: string): Link | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : "https:" + "//" + t);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
    const name = u.hostname.replace(/^www\./, "").split(".")[0];
    return { url: u.href, name: name[0].toUpperCase() + name.slice(1) };
  } catch {
    return null;
  }
}

export function LaunchPage() {
  const live = useLive();
  const { close } = useHost();
  const [links, save] = useKept<Link[]>("links", [], isLinks);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const pins = useMemo(() => (live?.config.pinned ?? []).slice(0, 24), [live]);
  const link = toLink(text);
  const open = (target: string) => {
    void ipc.launch(target).then(close).catch((e) => setError(String(e)));
  };
  const cell = `flex h-[74px] min-w-0 flex-col items-center justify-center gap-[6px] soft-13 ${ring} ${softer}`;
  return (
    <div className="flex h-full flex-col gap-[8px]">
      <div className="uis-scroll grid min-h-0 flex-1 auto-rows-[74px] grid-cols-[repeat(auto-fill,minmax(74px,1fr))] gap-[4px] overflow-y-auto">
        {pins.map((p) => (
          <button key={p.key} type="button" onClick={() => open(p.target)} className={cell}>
            <AppIcon source={p.icon || p.target} size={36} />
            <span className="w-full truncate px-[4px] text-center text-[11.5px]">{p.name}</span>
          </button>
        ))}
        {links.map((l) => (
          <div key={l.url} className="group relative">
            <button type="button" onClick={() => open(l.url)} title={l.url} className={`${cell} w-full`}>
              <span className="flex size-[36px] items-center justify-center soft-10 bg-[color-mix(in_srgb,var(--n-accent)_26%,transparent)] text-[17px] font-semibold">{l.name[0]}</span>
              <span className="w-full truncate px-[4px] text-center text-[11.5px]">{l.name}</span>
            </button>
            <span className="absolute right-0 top-0 opacity-0 focus-within:opacity-100 group-hover:opacity-100">
              <RoundButton icon="close" label={`Remove ${l.name}`} size={21} iconSize={12} onClick={() => save(links.filter((x) => x.url !== l.url))} />
            </span>
          </div>
        ))}
        {!pins.length && !links.length && <p className="col-span-full self-center text-center text-[12.5px] opacity-70">Pin apps in the dock, or add a web page below.</p>}
      </div>
      <div className="flex shrink-0 items-center gap-[6px]">
        <Field
          value={text}
          onChange={setText}
          icon="globe"
          placeholder="Add a web page: example.org"
          onEnter={() => {
            if (!link) return;
            save([...links.filter((l) => l.url !== link.url), link].slice(-40));
            setText("");
          }}
        />
        <span className="max-w-[180px] truncate text-[11.5px] opacity-75">{error ?? (text ? (link ? `Enter adds ${link.name}` : "Not a web address") : "")}</span>
      </div>
    </div>
  );
}
