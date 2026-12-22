# Hot Corners fix, ready but never run: applies to main of 22 Dec 2026 (run it from anywhere, then test: pages.mjs corners has to be added to the list).
import os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','')
class F:
    def __init__(s,p): s.p=R+p; t=open(s.p,newline='').read(); s.c='\r\n' in t; s.t=t.replace('\r\n','\n')
    def sub(s,a,b,n=1):
        assert s.t.count(a)==n,(s.p,s.t.count(a),a[:110]); s.t=s.t.replace(a,b); return s
    def done(s): open(s.p,'w',newline='').write(s.t.replace('\n','\r\n') if s.c else s.t)
m=F('app/src/lib/modules.ts')
m.sub('''const CORNER_NEEDS: Partial<Record<HotCorner, ModuleId>> = {''','''export const CORNER_NEEDS: Partial<Record<HotCorner, ModuleId>> = {''')
m.sub('''const ITEM_NEEDS:''','''/** What has to be switched on before this corner action can happen. */
export function cornerMissing(action: HotCorner, m: Modules | undefined): ModuleInfo[] {
  const need = CORNER_NEEDS[action];
  if (!need) return [];
  const info = MODULES.find((x) => x.id === need);
  return [need, ...(info?.needs ?? [])].filter((id) => !isOn(m, id)).flatMap((id) => MODULES.filter((x) => x.id === id));
}
const ITEM_NEEDS:''').done()
s=F('app/src/lib/settings.ts')
s.sub('export function resolve(config: Config, packs: PackInfo[]): { settings: Settings; pack: PackInfo | undefined } {','''/** `settings` is what happens now (what a module that is off does is off too);
 *  `chosen` is what the person picked, whether its module is on or not: a page
 *  that shows a choice reads this, or it would say "Nothing" for a corner that
 *  has an action. */
export function resolve(config: Config, packs: PackInfo[]): { settings: Settings; chosen: Settings; pack: PackInfo | undefined } {''')
s.sub('''  s = applyModules(s, config.modules);
  return { settings: s, pack };''','''  return { settings: applyModules(s, config.modules), chosen: s, pack };''')
s.sub('export type Live = { config: Config; packs: PackInfo[]; settings: Settings; pack','export type Live = { config: Config; packs: PackInfo[]; settings: Settings; chosen: Settings; pack').done()
p=F('app/src/views/Settings.tsx')
p.sub('<CornersPage s={live.settings} t={t} />','<CornersPage live={live} t={t} />')
p.sub('''function CornersPage({ s, t }: { s: S; t: Theme }) {
  const c = s.hotCorners;
''','''function CornersPage({ live, t }: { live: Live; t: Theme }) {
  // What was picked, not what happens now: with the module off nothing happens,
  // and every corner said "Nothing" whatever one picked.
  const c = live.chosen.hotCorners;
  const modules = live.config.modules;
  const on = isOn(modules, "hotCorners");
  /** An action picked is an action wanted: what it needs comes on with it. */
  const pick = (k: string, v: HotCorner) => {
    const need = CORNER_NEEDS[v];
    void ipc.setConfig({
      overrides: { hotCorners: { [k]: v } },
      ...(v === "none" ? {} : { modules: { hotCorners: { enabled: true }, ...(need ? { [need]: { enabled: true } } : {}) } }),
    });
  };
  const waiting = on ? CORNERS.flatMap(([k, name]) => { const missing = cornerMissing(c[k], modules); return missing.length ? [{ k, name, missing }] : []; }) : [];
''')
p.sub('''        Rest the pointer in a corner of the screen to start an action.
      </Header>
      <Card t={t}>
        <div className="p-[12px]">''','''        Rest the pointer in a corner of the screen to start an action.
      </Header>
      <Card t={t}>
        <Row label="Use hot corners" hint={on ? undefined : "Off: nothing happens in a corner. Picking an action turns them on."} t={t}>
          <Toggle value={on} onChange={(v) => void ipc.setConfig({ modules: { hotCorners: { enabled: v } } })} />
        </Row>
        <div className="p-[12px]">''')
p.sub('<CornerPick value={c[k]} onChange={(v) => set(k, v)} label','<CornerPick value={c[k]} onChange={(v) => pick(k, v)} label')
p.sub('''background: c[k] === "none" ? "transparent" : "#fff", boxShadow: c[k] === "none" ? "none" : "0 0 6px rgba(255,255,255,.9)" }}
              />
            ))}
          </div>
        </div>
''','''background: !on || c[k] === "none" ? "transparent" : "#fff", boxShadow: !on || c[k] === "none" ? "none" : "0 0 6px rgba(255,255,255,.9)" }}
              />
            ))}
          </div>
        </div>
        {waiting.map(({ k, name, missing }) => (
          <Row key={k} label={`${name}: ${CORNER_ACTIONS.find(([v]) => v === c[k])![1]}`} hint={`Needs ${missing.map((m) => m.name).join(" and ")}, which ${missing.length > 1 ? "are" : "is"} off.`} t={t}>
            <Button t={t} onClick={() => void ipc.setConfig({ modules: Object.fromEntries(missing.map((m) => [m.id, { enabled: true }])) })}>
              Turn on
            </Button>
          </Row>
        ))}
''')
p.sub('import { CATEGORIES, MODULES,','import { CATEGORIES, CORNER_NEEDS, MODULES, cornerMissing,').done()
r=F('app/src-tauri/src/corners.rs')
a=r.t.index('        let now = Instant::now();\n        let same = matches!'); b=r.t.index('    RUNNING.store(false, Ordering::SeqCst);\n}\n\n/// Show (in that')
r.t=r.t[:a]+'''        let blocked = || buttons_held() || here.as_ref().is_some_and(|h| crate::appbar::is_fullscreen(&h.4)) || crate::hub::away();
        let was = v.corner.clone();
        let spot = here.as_ref().map(|(l, c, a, d, _)| (l.as_str(), *c, a.as_str(), *d));
        let s = v.step(spot, blocked, Instant::now());
        // The note belongs to the corner it went up in.
        if let (Some(show), Some((label, corner))) = (s.note, was.as_ref().or(v.corner.as_ref())) {
            note(label, corner, show);
        }
        if s.cancelled {
            uis_restore::log::line("app", "hot corner: sleep cancelled (the pointer moved away)");
        }
        if s.fire && let Some((label, corner, action, ..)) = &here {
            fire(label, corner, action);
        }
    }
'''+r.t[b:]
r.sub('''fn cancel_note(v: &Visit) {
    if let Some((label, _)) = &v.corner {
        note(label, "", false);
        uis_restore::log::line("app", "hot corner: sleep cancelled (the pointer moved away)");
    }
}

''','\n' if False else '')
r.sub('''static MONS: Mutex''','''/// What one look at the pointer leads to.
#[derive(Default, Debug, PartialEq)]
struct Step {
    /// The sleep note: up, or down again.
    note: Option<bool>,
    /// The pointer left while the sleep note was up.
    cancelled: bool,
    fire: bool,
}

impl Visit {
    /// One look: the pointer is in this corner (window, corner, action, how long to
    /// rest in ms), or in none that does something. `blocked`: a mouse button is
    /// held, a full-screen app runs, or the user session is away.
    fn step(&mut self, here: Option<(&str, &'static str, &str, u64)>, blocked: impl FnOnce() -> bool, now: Instant) -> Step {
        let mut s = Step::default();
        let same = matches!((&here, &self.corner), (Some((l, c, ..)), Some((vl, vc))) if l == vl && c == vc);
        if !same {
            if self.asked.is_some() {
                (s.note, s.cancelled) = (Some(false), true);
            }
            *self = Visit { corner: here.map(|(l, c, ..)| (l.to_string(), c)), since: here.map(|_| now), ..Default::default() };
            return s;
        }
        let Some((_, _, action, delay)) = here else { return s };
        if self.fired {
            return s;
        }
        if blocked() {
            // A drag or a click into the corner, or a full-screen app: nothing now,
            // and the rest starts again afterwards (a sleep note goes away).
            if self.asked.take().is_some() {
                s.note = Some(false);
            }
            self.since = Some(now);
            return s;
        }
        if now - self.since.unwrap_or(now) < Duration::from_millis(delay.clamp(100, 3000)) {
            return s;
        }
        if action == "sleep" {
            match self.asked {
                None => {
                    self.asked = Some(now);
                    s.note = Some(true);
                    return s;
                }
                Some(t) if now - t < SLEEP_CONFIRM => return s,
                Some(_) => {
                    self.asked = None;
                    s.note = Some(false);
                }
            }
        }
        self.fired = true;
        s.fire = true;
        s
    }
}

static MONS: Mutex''')
r.sub('    use super::corner_at;\n','    use super::{corner_at, Step, Visit};\n    use std::time::{Duration, Instant};\n')
r.t=r.t.rstrip('\n')
assert r.t.endswith('}\n}')
r.t=r.t[:-1]+'''
    /// A pretend pointer rests at a point for `ms`, looked at every 16 ms, with this
    /// action in all four corners: how often it fired, and the note's ups and downs.
    fn rest(v: &mut Visit, t: &mut Instant, at: (i32, i32), action: &str, held: bool, ms: u64) -> (u32, Vec<bool>, bool) {
        let (mut fired, mut notes, mut cancelled) = (0, vec![], false);
        for _ in 0..ms / 16 {
            *t += Duration::from_millis(16);
            let here = corner_at(R, at.0, at.1, 3).map(|c| ("bar-0", c, action, 500));
            let Step { note, cancelled: c, fire } = v.step(here, || held, *t);
            fired += fire as u32;
            notes.extend(note);
            cancelled |= c;
        }
        (fired, notes, cancelled)
    }

    #[test]
    fn every_action_fires_in_every_corner_once_a_visit() {
        let all = ["screensaver", "start", "overview", "task-view", "desktop", "notifications", "controls", "strip", "lock", "sleep"];
        for at in [(0, 0), (1919, 0), (0, 1079), (1919, 1079)] {
            for action in all {
                let (mut v, mut t) = (Visit::default(), Instant::now());
                let asks = action == "sleep";
                assert_eq!(rest(&mut v, &mut t, at, action, false, 400).0, 0, "{action}: not at once");
                let (fired, notes, _) = rest(&mut v, &mut t, at, action, false, 3000);
                assert_eq!((fired, notes), (1, if asks { vec![true, false] } else { vec![] }), "{action} at {at:?}: once, however long it rests");
                rest(&mut v, &mut t, (900, 500), action, false, 100);
                assert_eq!(rest(&mut v, &mut t, at, action, false, 2000).0, 1, "{action}: again on the next visit");
            }
        }
    }

    #[test]
    fn passing_by_dragging_and_leaving_do_nothing() {
        let (mut v, mut t) = (Visit::default(), Instant::now());
        assert_eq!(rest(&mut v, &mut t, (0, 0), "start", false, 300).0, 0, "passing by");
        assert_eq!(rest(&mut v, &mut t, (1919, 0), "start", false, 300).0, 0, "on to the next corner: the rest starts again");
        assert_eq!(rest(&mut v, &mut t, (1919, 0), "start", true, 2000).0, 0, "a button is held");
        assert_eq!(rest(&mut v, &mut t, (1919, 0), "start", false, 400).0, 0, "let go: from the start");
        // Sleep: away while the note is up, and nothing sleeps.
        let (mut v, mut t) = (Visit::default(), Instant::now());
        assert_eq!(rest(&mut v, &mut t, (0, 1079), "sleep", false, 900), (0, vec![true], false));
        assert_eq!(rest(&mut v, &mut t, (500, 500), "sleep", false, 2000), (0, vec![false], true));
    }
}
'''
r.done()
open(R+'scripts/test/pages/corners.js','w').write('''// Settings > Hot Corners: every action can be picked for every corner and stays,
// also when the module was off (then it comes on) and when one action needs
// another module. `~&off=1`-less: the bench's settings really change.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
[...doc.querySelectorAll("nav button")].find((b) => b.textContent.trim() === "Hot Corners").click();
await wait(150);
const picks = () => [...doc.querySelectorAll("main select[aria-label$=corner]")].filter((e) => e.offsetParent);
const shown = () => picks().map((e) => e.value).join();
const toggle = () => doc.querySelector('main [role="switch"]');
check(`the four defaults are shown (${shown()})`, shown() === "screensaver,start,sleep,overview");
// The module off: what was picked is still what one sees.
bench.set({ modules: { hotCorners: { enabled: false } } });
await wait(80);
check(`off: still shown (${shown()})`, shown() === "screensaver,start,sleep,overview");
check("off: the page says so", /Off: nothing happens/.test(doc.querySelector("main").textContent));
const set = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, "value").set;
const all = [...picks()[0].options].map((o) => o.value);
check(`eleven actions (${all.length})`, all.length === 11);
for (let i = 0; i < 4; i++)
  for (const a of all) {
    bench.set({ modules: { hotCorners: { enabled: false } } });
    await wait(5);
    set.call(picks()[i], a);
    picks()[i].dispatchEvent(new win.Event("change", { bubbles: true }));
    await wait(25);
    check(`corner ${i + 1}, ${a}: stays (${picks()[i].value})`, picks()[i].value === a);
    const sent = bench.calls.filter(([c]) => c === "set_config").at(-1)[1].patch;
    check(`corner ${i + 1}, ${a}: saved, and hot corners on`, Object.values(sent.overrides.hotCorners)[0] === a && (a === "none") === !sent.modules?.hotCorners?.enabled);
  }
// One that needs a module which is off says so, with a way to turn it on.
bench.set({ overrides: { hotCorners: { tl: "overview", tr: "none", bl: "none", br: "none" } }, modules: { hotCorners: { enabled: true }, windowOverview: { enabled: false } } });
await wait(80);
const on = [...doc.querySelectorAll("main button")].find((b) => b.textContent.trim() === "Turn on" && b.offsetParent);
check("an action whose module is off says what it needs", !!on);
on?.click();
await wait(80);
check("and turns it on", ![...doc.querySelectorAll("main button")].some((b) => b.textContent.trim() === "Turn on" && b.offsetParent));
return { bad };
''')
