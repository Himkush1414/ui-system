// "Call mum tomorrow 6pm" -> what and when. Plain rules, no service. Pure.
export type Reminder = { id: number; text: string; at: number; done?: boolean; /** The notch has told it. */ said?: boolean };

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const index = (list: string[], word: string) => list.findIndex((d) => word.length >= 3 && d.startsWith(word));

/** The words without the time, and the moment. A day without a time is 9:00;
 *  a time that is over today is tomorrow's. Null: no text is left. */
export function parseReminder(input: string, now: Date, day?: Date): { text: string; at: number } | null {
  let rest = ` ${input.trim().replace(/\s+/g, " ")} `;
  const take = (re: RegExp) => {
    const m = re.exec(rest);
    if (m) rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
    return m;
  };
  const done = (at: number) => {
    const text = rest.replace(/\s+/g, " ").trim().replace(/^(remind me to|to|at|on)\s+/i, "").replace(/\s+(at|on|in)$/i, "");
    return text ? { text: text[0].toUpperCase() + text.slice(1), at } : null;
  };

  const soon = take(/ in (\d{1,3}|an?|half an) ?(m|min|mins|minutes?|h|hrs?|hours?|days?|weeks?) /i);
  if (soon) {
    const n = /half/i.test(soon[1]) ? 0.5 : /^an?$/i.test(soon[1]) ? 1 : Number(soon[1]);
    const u = soon[2].toLowerCase();
    const ms = u.startsWith("m") ? 60_000 : u.startsWith("h") ? 3_600_000 : u.startsWith("d") ? 86_400_000 : 7 * 86_400_000;
    return done(now.getTime() + n * ms);
  }

  let date: Date | null = null;
  const plus = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
  if (take(/ (?:on )?(?:the )?day after tomorrow /i)) date = plus(2);
  else if (take(/ tomorrow /i)) date = plus(1);
  else if (take(/ today /i)) date = plus(0);
  else if (/ tonight /i.test(rest)) date = plus(0);
  if (!date) {
    const m = take(new RegExp(` (?:on )?(\\d{1,2})(?:st|nd|rd|th)?\\.? (${MONTHS.map((x) => `${x}|${x.slice(0, 3)}`).join("|")})\\.? `, "i"));
    const n = m ?? take(new RegExp(` (?:on )?(${MONTHS.map((x) => `${x}|${x.slice(0, 3)}`).join("|")})\\.? (\\d{1,2})(?:st|nd|rd|th)? `, "i"));
    if (n) {
      const [d, word] = m ? [n[1], n[2]] : [n[2], n[1]];
      const month = index(MONTHS, word.toLowerCase());
      date = new Date(now.getFullYear(), month, Number(d));
      if (date.getMonth() !== month) date = null;
      else if (date < plus(0)) date = new Date(now.getFullYear() + 1, month, Number(d));
    }
  }
  if (!date) {
    const m = take(new RegExp(` (?:on |next )?(${DAYS.map((x) => `${x}|${x.slice(0, 3)}`).join("|")}) `, "i"));
    if (m) date = plus((index(DAYS, m[1].toLowerCase()) - now.getDay() + 7) % 7 || 7);
  }

  let time: [number, number] | null = null;
  const clock = take(/ (?:at |@ ?)?(\d{1,2})(?:[:.](\d{2}))? ?(am|pm|a\.m\.|p\.m\.) /i) ?? take(/ (?:at |@ ?)?(\d{1,2}):(\d{2}) /) ?? take(/ (?:at |@ ?)(\d{1,2}) /i);
  if (clock) {
    let h = Number(clock[1]);
    const m = Number(clock[2] ?? 0);
    const half = clock[3]?.[0].toLowerCase();
    if (half && h >= 1 && h <= 12) h = (h % 12) + (half === "p" ? 12 : 0);
    if (h < 24 && m < 60) time = [h, m];
  } else if (take(/ (?:at )?noon /i)) time = [12, 0];
  else if (take(/ tonight /i)) time = [20, 0];

  const on = date ?? day ?? null;
  if (!on && !time) return done(now.getTime() + 3_600_000);
  const base = on ?? plus(0);
  const at = new Date(base.getFullYear(), base.getMonth(), base.getDate(), ...(time ?? [9, 0]));
  if (!on && at <= now) at.setDate(at.getDate() + 1);
  return done(at.getTime());
}

/** ISO week number ("W50"). */
export function week(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
}
