// The Controls panel (top bar, four circles) as in the recording (t = 47 s): a
// 4-column grid of clear glass buttons with a Now Playing tile. Every button
// does a real Windows thing: Windows' own shortcuts and tools, or the matching
// Settings page (marked with an arrow when it only opens a page).
// And the privacy panel behind the indicator (apps using microphone, camera or
// location right now), as in macOS 27.3.

import { useEffect, useState, type ReactNode } from "react";
import { ipc, type MediaState, type PrivacyState } from "../../lib/ipc";
import { useIcon } from "../../lib/icons";
import type { Action } from "./menu";
import { Balance, Captions, Cast, Clipboard, Filters, Keyboard, Magnifier, Mic, Mirror, Moon, Pause, Play, Record, Skip, Smile, Snip, Timer } from "./StatusIcons";

type Props = { dark: boolean; onRun: (a: Action) => void };

const UNIT = 52;
const GAP = 10;

function Round({ label, icon, onClick, dark, wide, text }: { label: string; icon: ReactNode; onClick: () => void; dark: boolean; wide?: boolean; text?: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`flex items-center justify-center gap-[7px] rounded-full border outline-none transition-[filter,transform] duration-100 hover:brightness-125 active:scale-[.96] ${
        dark ? "border-white/[.18] bg-white/[.10]" : "border-black/[.08] bg-white/[.5]"
      } ${wide ? "col-span-2 justify-start px-[12px]" : ""}`}
      style={{ height: UNIT, boxShadow: "inset 0 1px 0 rgba(255,255,255,.18)" }}
    >
      <span className="flex size-[20px] shrink-0 items-center justify-center">{icon}</span>
      {text && <span className="text-left text-[11.5px] font-medium leading-[1.15]">{text}</span>}
    </button>
  );
}

function NowPlaying({ dark }: { dark: boolean }) {
  const [m, setM] = useState<MediaState | null>(null);
  useEffect(() => {
    ipc.media().then(setM);
  }, []);
  const art = useIcon(m?.app ?? null);
  const key = (k: "play-pause" | "next" | "previous") => ipc.mediaKey(k).then(setM);
  const sub = dark ? "text-white/55" : "text-black/50";
  return (
    <div
      className={`col-span-2 row-span-2 flex flex-col justify-between rounded-[18px] border p-[10px] ${dark ? "border-white/[.18] bg-white/[.10]" : "border-black/[.08] bg-white/[.5]"}`}
      style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,.18)" }}
    >
      <div className="flex items-center gap-[8px]">
        <span className={`flex size-[34px] shrink-0 items-center justify-center overflow-hidden rounded-[8px] ${dark ? "bg-white/[.12]" : "bg-black/[.06]"}`}>
          {art && <img src={art} width={26} height={26} alt="" draggable={false} />}
        </span>
        <div className="min-w-0">
          <div className="truncate text-[12px] font-semibold leading-tight">{m?.title ?? "Not Playing"}</div>
          {m?.artist && <div className={`truncate text-[11px] leading-tight ${sub}`}>{m.artist}</div>}
        </div>
      </div>
      <div className="flex items-center justify-around">
        <button type="button" aria-label="Previous" className="p-[4px] opacity-80 hover:opacity-100" onClick={() => key("previous")}>
          <Skip size={16} back />
        </button>
        <button type="button" aria-label={m?.playing ? "Pause" : "Play"} className="p-[4px]" onClick={() => key("play-pause")}>
          {m?.playing ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <button type="button" aria-label="Next" className="p-[4px] opacity-80 hover:opacity-100" onClick={() => key("next")}>
          <Skip size={16} />
        </button>
      </div>
    </div>
  );
}

export function ControlsPanel({ dark, onRun }: Props) {
  const sys = (name: string) => () => onRun({ do: "sys", name });
  const page = (p: string) => () => onRun({ do: "settings", page: p });
  const sub = dark ? "text-white/55" : "text-black/50";
  return (
    <div className="p-[12px]" style={{ width: 4 * UNIT + 3 * GAP + 24 }}>
      <div className="grid grid-cols-4" style={{ gap: GAP, gridAutoRows: UNIT }}>
        <NowPlaying dark={dark} />
        <Round dark={dark} label="Live captions (Win Ctrl L)" icon={<Captions size={19} />} onClick={sys("live-captions")} />
        <Round dark={dark} label="Voice typing (Win H)" icon={<Mic size={19} />} onClick={sys("voice-typing")} />
        <Round dark={dark} label="Screenshot (Win Shift S)" icon={<Snip size={19} />} onClick={sys("snip")} />
        <Round dark={dark} label="Record the screen (Win Shift R)" icon={<Record size={19} />} onClick={sys("screen-record")} />
        <Round dark={dark} label="Emoji (Win .)" icon={<Smile size={19} />} onClick={sys("emoji")} />
        <Round dark={dark} label="Clipboard history (Win V)" icon={<Clipboard size={19} />} onClick={sys("clipboard")} />
        <Round dark={dark} label="On-screen keyboard" icon={<Keyboard size={19} />} onClick={sys("on-screen-keyboard")} />
        <Round dark={dark} label="Magnifier (Win +)" icon={<Magnifier size={19} />} onClick={sys("magnifier")} />
        <Round dark={dark} label="Timer (Clock)" icon={<Timer size={19} />} onClick={sys("timer")} />
        <Round dark={dark} label="Cast to a display (Win K)" icon={<Cast size={19} />} onClick={sys("cast")} />
        <Round dark={dark} label="Project (Win P)" icon={<Mirror size={19} />} onClick={sys("project")} />
        <Round dark={dark} label="Color filters (opens Settings)" icon={<Filters size={19} />} onClick={page("ms-settings:easeofaccess-colorfilter")} />
        <Round dark={dark} wide label="Left & right sound balance (opens Settings)" icon={<Balance size={19} />} text="Left & Right" onClick={page("ms-settings:easeofaccess-audio")} />
        <Round dark={dark} wide label="Do not disturb (opens Settings)" icon={<Moon size={17} />} text="Do Not Disturb" onClick={page("ms-settings:notifications")} />
      </div>
      <div className="mt-[10px] flex justify-center">
        <button type="button" className={`rounded-full px-[10px] py-[3px] text-[11px] ${sub} hover:brightness-150`} onClick={() => onRun({ do: "ui-settings" })}>
          Edit Controls…
        </button>
      </div>
    </div>
  );
}

const KINDS: { key: keyof PrivacyState; label: string; color: string; page: string }[] = [
  { key: "microphone", label: "Microphone", color: "#FF9F0A", page: "ms-settings:privacy-microphone" },
  { key: "camera", label: "Camera", color: "#30D158", page: "ms-settings:privacy-webcam" },
  { key: "location", label: "Location", color: "#BF5AF2", page: "ms-settings:privacy-location" },
];

export function PrivacyPanel({ dark, onRun, state }: Props & { state: PrivacyState | null }) {
  const sub = dark ? "text-white/55" : "text-black/50";
  const used = KINDS.filter((k) => (state?.[k.key].length ?? 0) > 0);
  return (
    <div className="w-[272px] py-[8px]">
      <div className="px-[14px] pb-[4px] font-semibold">In use now</div>
      {used.length === 0 && <div className={`px-[14px] pb-[6px] text-[12px] ${sub}`}>No app is using the microphone, camera or location.</div>}
      {used.map((k) => (
        <button
          key={k.key}
          type="button"
          className="mx-[5px] flex w-[calc(100%-10px)] items-start gap-[9px] rounded-[8px] px-[9px] py-[5px] text-left outline-none hover:bg-white/[.10]"
          onClick={() => onRun({ do: "settings", page: k.page })}
        >
          <span className="mt-[5px] size-[8px] shrink-0 rounded-full" style={{ background: k.color }} />
          <span className="min-w-0">
            <span className="block text-[12.5px] font-medium">{k.label}</span>
            <span className={`block truncate text-[11.5px] ${sub}`}>{state![k.key].join(", ")}</span>
          </span>
        </button>
      ))}
      <div className={`mx-[10px] my-[5px] h-px ${dark ? "bg-white/[.12]" : "bg-black/[.1]"}`} />
      <button type="button" className="mx-[5px] w-[calc(100%-10px)] rounded-[6px] px-[9px] py-[3px] text-left hover:bg-white/[.10]" onClick={() => onRun({ do: "settings", page: "ms-settings:privacy" })}>
        Privacy & security settings…
      </button>
    </div>
  );
}
