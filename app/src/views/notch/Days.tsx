// The calendar with reminders in plain words, and notes.
import { useEffect, useMemo, useState } from "react";
import { age, clock } from "../../lib/notch";
import { parseReminder, week, type Reminder } from "../../lib/remind";
import { useClock } from "../../lib/shellHooks";
import { Icon } from "../parts/Icon";
import { Chip, Empty, Field, RoundButton, Tile, ring, softer, useKept } from "./ui";

export const isReminders = (v: unknown): v is Reminder[] => Array.isArray(v) && v.every((r) => r && typeof r.text === "string" && Number.isFinite(r.at) && Number.isFinite(r.id));
const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const firstDay = () => ((new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number } }).getWeekInfo?.().firstDay ?? 1) % 7;

export function CalendarPage() {
  const now = useClock(false);
  const [list, save] = useKept<Reminder[]>("reminders", [], isReminders);
  const [text, setText] = useState("");
  const [day, setDay] = useState<Date | null>(null);
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const preview = text.trim() ? parseReminder(text, now, day ?? undefined) : null;
  const add = () => {
    if (!preview) return;
    save([...list, { id: Date.now(), ...preview }].sort((a, b) => a.at - b.at).slice(-200));
    setText("");
  };
  const shown = day ?? now;
  const items = day && !same(day, now) ? list.filter((r) => same(new Date(r.at), day)) : list.filter((r) => !r.done || same(new Date(r.at), now));
  const when = (at: number) => {
    const d = new Date(at);
    return same(d, now) ? clock(d) : `${d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }).replace(/,/g, "")} ${clock(d)}`;
  };
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_224px] gap-[14px]">
      <div className="flex min-h-0 flex-col">
        <div className="flex shrink-0 items-center gap-[12px]">
          <span className="text-[38px] font-semibold leading-none tabular-nums tracking-[-.04em]">{shown.getDate()}</span>
          <span className="min-w-0 leading-[1.3]">
            <span className="block truncate font-semibold text-[var(--n-accent)]">{shown.toLocaleDateString([], { weekday: "long" })}</span>
            <span className="block truncate text-[12px] opacity-75">
              {same(shown, now) ? "Today" : shown.toLocaleDateString([], { month: "long", year: "numeric" })} · week {week(shown)}
            </span>
          </span>
        </div>
        <div className="uis-scroll my-[7px] min-h-0 flex-1 overflow-y-auto">
          {!items.length && <p className="pt-[8px] text-[12px] opacity-65">No reminders{day && !same(day, now) ? " on this day" : ""}.</p>}
          {items.map((r) => (
            <div key={r.id} className="group flex items-center gap-[8px] py-[3px]">
              <button type="button" aria-label={r.done ? `Not done: ${r.text}` : `Done: ${r.text}`} onClick={() => save(list.map((x) => (x.id === r.id ? { ...x, done: !x.done } : x)))} className={`flex size-[17px] shrink-0 items-center justify-center rounded-full border-[1.6px] ${ring} ${r.done ? "border-transparent bg-[var(--uis-accent)] text-white" : "border-current opacity-70 hover:opacity-100"}`}>
                {r.done && <Icon name="check" size={11} weight={3} />}
              </button>
              <span className={`min-w-0 flex-1 truncate text-[12.5px] ${r.done ? "line-through opacity-55" : ""}`}>{r.text}</span>
              <span className={`text-[11.5px] tabular-nums ${!r.done && r.at < now.getTime() ? "text-[var(--n-accent)]" : "opacity-70"}`}>{when(r.at)}</span>
              <RoundButton icon="close" label={`Delete: ${r.text}`} size={20} iconSize={12} onClick={() => save(list.filter((x) => x.id !== r.id))} />
            </div>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-[6px]">
          <Field value={text} onChange={setText} onEnter={add} icon="alerts" placeholder="Call mum tomorrow 6pm" label="New reminder, with its time in words" />
          <RoundButton icon="plus" label="Add the reminder" size={30} solid={!!preview} disabled={!preview} onClick={add} />
        </div>
        <div className="h-[15px] shrink-0 truncate pl-[2px] pt-[2px] text-[11px] opacity-75">{preview ? `${preview.text}, ${when(preview.at)}` : text.trim() ? "Add what it is about." : ""}</div>
      </div>
      <Tile className="flex min-h-0 flex-col px-[10px] py-[8px]">
        <div className="mb-[2px] flex items-center">
          <span className="flex-1 truncate pl-[5px] text-[12.5px] font-semibold">{month.toLocaleDateString([], { month: "long", year: "numeric" })}</span>
          <RoundButton icon="left" label="Month before" size={22} iconSize={13} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} />
          <button
            type="button"
            aria-label="Go to today"
            onClick={() => {
              setDay(null);
              setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
            }}
            className={`size-[22px] rounded-full ${ring} ${softer}`}
          >
            <span className="mx-auto block size-[5px] rounded-full bg-current" />
          </button>
          <RoundButton icon="right" label="Month after" size={22} iconSize={13} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} />
        </div>
        <Month month={month} now={now} day={day} marks={list} onPick={(d) => setDay(day && same(d, day) ? null : d)} />
      </Tile>
    </div>
  );
}

function Month({ month, now, day, marks, onPick }: { month: Date; now: Date; day: Date | null; marks: Reminder[]; onPick: (d: Date) => void }) {
  const start = firstDay();
  const cells = useMemo(() => {
    const lead = (month.getDay() - start + 7) % 7;
    return Array.from({ length: 42 }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i - lead + 1));
  }, [month, start]);
  const marked = new Set(marks.filter((r) => !r.done).map((r) => new Date(r.at).toDateString()));
  return (
    <div className="grid min-h-0 flex-1 grid-cols-7 content-between text-center text-[11px] tabular-nums">
      {cells.slice(0, 7).map((d) => (
        <span key={d.getDay()} aria-hidden className="opacity-65">
          {d.toLocaleDateString([], { weekday: "narrow" })}
        </span>
      ))}
      {cells.map((d) => {
        const today = same(d, now);
        const picked = day && same(d, day);
        return (
          <button
            key={d.toDateString()}
            type="button"
            aria-label={`${d.toLocaleDateString([], { day: "numeric", month: "long" })}${marked.has(d.toDateString()) ? ", has reminders" : ""}`}
            aria-current={today ? "date" : undefined}
            aria-pressed={!!picked}
            onClick={() => onPick(d)}
            className={`relative mx-auto flex h-[20px] w-[24px] items-center justify-center rounded-full ${ring} ${today ? "bg-[var(--uis-accent)] font-semibold text-white" : picked ? "bg-[color-mix(in_srgb,currentColor_22%,transparent)]" : softer} ${d.getMonth() !== month.getMonth() && !today ? "opacity-45" : ""}`}
          >
            {d.getDate()}
            {marked.has(d.toDateString()) && <span className="absolute bottom-[1px] size-[3px] rounded-full bg-current" />}
          </button>
        );
      })}
    </div>
  );
}

type Note = { id: number; text: string; at: number };
const isNotes = (v: unknown): v is Note[] => Array.isArray(v) && v.every((n) => n && typeof n.text === "string" && Number.isFinite(n.id));

export function NotesPage() {
  const now = useClock(false).getTime();
  const [notes, save, ready] = useKept<Note[]>("notes", [], isNotes);
  const [open, setOpen] = useState<number | null>(null);
  const [asked, setAsked] = useState(false);
  const [fresh, setFresh] = useState(false);
  const note = notes.find((n) => n.id === open) ?? notes[0];
  useEffect(() => setAsked(false), [note?.id]);
  const add = () => {
    const n = { id: Date.now(), text: "", at: Date.now() };
    save([n, ...notes.filter((x) => x.text.trim())].slice(0, 200));
    setOpen(n.id);
    setFresh(true);
  };
  if (ready && !note)
    return (
      <Empty icon="notes" title="No notes yet" action={<Chip on onClick={add}>New note</Chip>}>
        Kept on this PC only, in your own settings folder.
      </Empty>
    );
  if (!note) return null;
  const title = (n: Note) => n.text.trim().split("\n")[0] || "New note";
  return (
    <div className="grid h-full grid-cols-[176px_minmax(0,1fr)] gap-[10px]">
      <div className="flex min-h-0 flex-col gap-[6px]">
        <button type="button" onClick={add} className={`flex h-[30px] shrink-0 items-center gap-[7px] rounded-[10px] bg-[color-mix(in_srgb,currentColor_10%,transparent)] px-[10px] text-[12.5px] font-medium ${ring} ${softer}`}>
          <Icon name="plus" size={14} weight={2.2} /> New note
        </button>
        <div className="uis-scroll min-h-0 flex-1 space-y-[2px] overflow-y-auto">
          {notes.map((n) => (
            <button key={n.id} type="button" aria-current={n.id === note.id} onClick={() => setOpen(n.id)} className={`block w-full rounded-[10px] px-[10px] py-[5px] text-left ${ring} ${n.id === note.id ? "bg-[color-mix(in_srgb,currentColor_16%,transparent)]" : softer}`}>
              <span className="block truncate text-[12.5px] font-medium">{title(n)}</span>
              <span className="block text-[11px] opacity-65">{age(n.at, now)}</span>
            </button>
          ))}
        </div>
      </div>
      <Tile className="flex min-h-0 flex-col px-[13px] pb-[7px] pt-[11px]">
        <div className="min-h-0 flex-1">
          <Field key={note.id} area focus={fresh && note.text === ""} value={note.text} placeholder="Write something" label="Note" onChange={(text) => save([{ ...note, text, at: Date.now() }, ...notes.filter((n) => n.id !== note.id)])} />
        </div>
        <div className="flex h-[24px] shrink-0 items-center justify-between text-[11px]">
          <span className="opacity-65">{note.text ? `Saved ${age(note.at, now) === "now" ? "just now" : `${age(note.at, now)} ago`}` : ""}</span>
          {asked ? (
            <span className="flex items-center gap-[4px]">
              Delete this note?
              <Chip
                on
                onClick={() => {
                  save(notes.filter((n) => n.id !== note.id));
                  setAsked(false);
                }}
              >
                Delete
              </Chip>
              <Chip onClick={() => setAsked(false)}>Keep</Chip>
            </span>
          ) : (
            <RoundButton icon="trash" label="Delete this note" size={24} iconSize={15} onClick={() => (note.text.trim() ? setAsked(true) : save(notes.filter((n) => n.id !== note.id)))} />
          )}
        </div>
      </Tile>
    </div>
  );
}
