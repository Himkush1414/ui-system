// Clipboard history, the file shelf and quick launch: things to pick up,
// put back and drag into other apps.
import { useEffect, useMemo, useRef, useState } from "react";
import { ipc, onOwn, type ClipCard, type ClipView, type FileInfo } from "../../lib/ipc";
import { age } from "../../lib/notch";
import { setOverride, useLive } from "../../lib/settings";
import { useClock } from "../../lib/shellHooks";
import { Icon, type IconName } from "../parts/Icon";
import { AppIcon, Chip, Empty, Field, RoundButton, Solid, ring, soft, softer, useDragOut, useHost, useKept } from "./ui";

export function useClip(): ClipView | null {
  const [v, setV] = useState<ClipView | null>(null);
  useEffect(() => {
    void ipc.clip().then(setV).catch(() => {});
    const un = onOwn<ClipView>("clip-changed", setV);
    return () => void un.then((f) => f());
  }, []);
  return v;
}

const KINDS: { id: "all" | ClipCard["kind"]; label: string }[] = [
  { id: "all", label: "All" }, { id: "text", label: "Text" }, { id: "link", label: "Links" }, { id: "image", label: "Pictures" }, { id: "files", label: "Files" },
];
const SIGN: Record<ClipCard["kind"], IconName> = { text: "text", link: "link", image: "image", files: "file" };
const base = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export function ClipboardPage() {
  const view = useClip();
  const now = useClock(false).getTime();
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("all");
  const [find, setFind] = useState("");
  const [mode, setMode] = useState<"" | "find" | "write" | "clear">("");
  const [text, setText] = useState("");
  const [copied, setCopied] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const drag = useDragOut();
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
  const items = view.items.filter((c) => (kind === "all" || c.kind === kind) && (!q || c.text.toLowerCase().includes(q) || c.files.some((f) => base(f).toLowerCase().includes(q))));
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
            {KINDS.map((k) => (
              <Chip key={k.id} on={kind === k.id} onClick={() => setKind(k.id)}>
                {k.label}
              </Chip>
            ))}
            <span className="min-w-0 flex-1 truncate pl-[6px] text-[11.5px] text-[var(--n-accent)]">{error ?? drag.error ?? (view.paused ? "Paused" : "")}</span>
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
        <div data-wheel className="uis-scroll-x flex min-h-0 flex-1 gap-[9px] overflow-x-auto pb-[4px]" onWheel={(e) => !e.deltaX && (e.currentTarget.scrollLeft += e.deltaY)}>
          {items.map((c) => (
            <div key={c.id} className={`group relative flex w-[146px] shrink-0 flex-col overflow-hidden rounded-[14px] ${soft}`} {...drag.start(() => ({ clip: c.id }))}>
              <button type="button" aria-label={`Copy ${c.kind === "image" ? "the picture" : c.kind === "files" ? base(c.files[0] ?? "files") : c.text.slice(0, 60)}`} onClick={() => run(ipc.clipDo("copy", c.id).then(() => setCopied(c.id)))} className={`min-h-0 flex-1 cursor-default overflow-hidden rounded-[14px] text-left ${ring}`}>
                <Preview c={c} />
              </button>
              <div className="flex h-[27px] shrink-0 items-center gap-[5px] pl-[10px] pr-[3px] text-[11px]">
                {copied === c.id ? (
                  <span className="flex flex-1 items-center gap-[4px] text-[var(--n-accent)]">
                    <Icon name="check" size={13} weight={2.4} /> Copied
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
        {c.count > 1 && <span className="text-[11px] opacity-70">and {c.count - 1} more</span>}
      </span>
    );
  return <span className={`block size-full whitespace-pre-wrap break-words px-[10px] pt-[9px] text-[11.5px] leading-[1.42] ${c.kind === "link" ? "text-[var(--n-accent)]" : ""}`}>{c.text.trim()}</span>;
}

// --------------------------------------------------------------- the shelf

const isPaths = (v: unknown): v is string[] => Array.isArray(v) && v.every((p) => typeof p === "string");
const size = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(1)} GB`);

/** Files to hold for a moment: only their places are kept. They are never
 *  copied, moved or deleted by us. */
export function ShelfPage({ over }: { over: boolean }) {
  const [paths, save] = useKept<string[]>("shelf", [], isPaths);
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [moves, setMoves] = useState(false);
  const drag = useDragOut();
  const refresh = () => void ipc.filesInfo(paths).then(setFiles).catch(() => setFiles([]));
  useEffect(refresh, [paths]);
  // Files that were moved away leave the shelf with the next look.
  const gone = paths.length - files.length;
  if (over || !paths.length)
    return (
      <div className={`flex h-full items-center justify-center rounded-[18px] border-2 border-dashed transition-colors duration-150 ${over ? "border-[var(--n-accent)] bg-[color-mix(in_srgb,var(--n-accent)_14%,transparent)]" : "border-[color-mix(in_srgb,currentColor_26%,transparent)]"}`}>
        <Empty icon="shelf" title={over ? "Drop them on the shelf" : "The shelf is empty"}>
          {over ? undefined : "Drag files onto the notch to hold them here, then drag them out where you need them. They stay where they are."}
        </Empty>
      </div>
    );
  return (
    <div className="flex h-full flex-col gap-[8px]">
      <div className="flex h-[28px] shrink-0 items-center gap-[6px]">
        <span className="flex-1 truncate pl-[2px] text-[13px] font-semibold">
          {files.length} on the shelf
          <span className="pl-[8px] text-[11.5px] font-normal text-[var(--n-accent)]">{drag.error ?? (gone > 0 && files.length ? `${gone} not found` : "")}</span>
        </span>
        <span className={`flex rounded-full p-[2px] ${soft}`} role="radiogroup" aria-label="Dragging out">
          {[false, true].map((m) => (
            <button key={String(m)} type="button" role="radio" aria-checked={moves === m} onClick={() => setMoves(m)} className={`h-[22px] rounded-full px-[11px] text-[12px] font-medium ${ring} ${moves === m ? "bg-[color-mix(in_srgb,currentColor_22%,transparent)]" : "opacity-70"}`}>
              {m ? "Move" : "Copy"}
            </button>
          ))}
        </span>
        <span {...drag.start(() => ({ paths: files.map((f) => f.path), moves }))} className={`flex h-[26px] cursor-grab items-center gap-[5px] rounded-full px-[11px] text-[12px] font-medium ${soft} ${softer}`}>
          <Icon name="grip" size={13} /> Drag all
        </span>
        <Chip onClick={() => save([])}>Clear</Chip>
      </div>
      <div className="uis-scroll grid min-h-0 flex-1 auto-rows-[78px] grid-cols-[repeat(auto-fill,minmax(94px,1fr))] gap-[7px] overflow-y-auto">
        {files.map((f) => (
          <div key={f.path} className={`group relative flex flex-col items-center justify-center rounded-[13px] px-[6px] ${soft} ${softer}`} {...drag.start(() => ({ paths: [f.path], moves }))} title={`${f.name}${f.folder ? "" : `, ${size(f.size)}`}`}>
            <button type="button" aria-label={`Open ${f.name}`} onDoubleClick={() => void ipc.launch(f.path).catch(() => {})} className={`flex w-full cursor-default flex-col items-center gap-[5px] rounded-[10px] ${ring}`}>
              <AppIcon source={f.path} size={34} />
              <span className="w-full truncate text-center text-[11.5px]">{f.name}</span>
            </button>
            <span className="absolute right-[1px] top-[1px] opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
              <RoundButton icon="close" label={`Take ${f.name} off the shelf`} size={22} iconSize={12} onClick={() => save(paths.filter((p) => p !== f.path))} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Add files to the shelf, from any page of the notch. */
export function useShelfDrop(enabled: boolean, onOver: (over: boolean) => void) {
  const { hold } = useHost();
  const paths = useKept<string[]>("shelf", [], isPaths);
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
    // What Windows tells a window about files dragged over it.
    const uns = [
      onOwn<{ paths: string[] }>("tauri://drag-enter", (e) => e.paths?.length && over(true)),
      onOwn("tauri://drag-leave", () => over(false)),
      onOwn<{ paths: string[] }>("tauri://drag-drop", (e) => {
        over(false);
        const [now, save] = latest.current;
        if (e.paths?.length) save([...new Set([...e.paths, ...now])].slice(0, 100));
      }),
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
  const cell = `flex h-[74px] min-w-0 flex-col items-center justify-center gap-[6px] rounded-[13px] ${ring} ${softer}`;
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
              <span className="flex size-[36px] items-center justify-center rounded-[10px] bg-[color-mix(in_srgb,var(--n-accent)_26%,transparent)] text-[17px] font-semibold">{l.name[0]}</span>
              <span className="w-full truncate px-[4px] text-center text-[11.5px]">{l.name}</span>
            </button>
            <span className="absolute right-0 top-0 opacity-0 focus-within:opacity-100 group-hover:opacity-100">
              <RoundButton icon="close" label={`Remove ${l.name}`} size={21} iconSize={12} onClick={() => save(links.filter((x) => x.url !== l.url))} />
            </span>
          </div>
        ))}
        {!pins.length && !links.length && <p className="col-span-full self-center text-center text-[12px] opacity-70">Pin apps in the dock, or add a web page below.</p>}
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
