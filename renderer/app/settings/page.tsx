"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { play } from "@/lib/sound";
import {
  api,
  fmtTime,
  useNotes,
  useNow,
  useSettings,
  type AppInfo,
  type UpdateInfo,
  type PickResult,
} from "@/lib/api";
import Link from "next/link";
import { hasNew, useUpdates } from "@/lib/updates";
import { Shell } from "@/components/Shell";
import { GapDoodles, Pressed } from "@/components/Doodles";
import { ScrollArea } from "@/components/ScrollArea";
import { PaperPicker } from "@/components/PaperPicker";
import { Paper } from "@/components/Paper";
import { Popover, TimeField } from "@/components/When";
import { noticed } from "@shared/sense";
import type { NoteLook, Settings } from "@shared/types";
import { fmtMinutes } from "@shared/when";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const spring = { type: "spring", stiffness: 520, damping: 34 } as const;

function Row({
  k,
  sub,
  children,
}: {
  k: string;
  sub?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="srow">
      <div className="sk">
        <span>{k}</span>
        {sub && <small>{sub}</small>}
      </div>
      <div className="sv">{children}</div>
    </div>
  );
}

function Card({
  title,
  sub,
  children,
}: {
  title: string;
  sub: string;
  children: ReactNode;
}) {
  return (
    <section className="card">
      <header>
        <h2>{title}</h2>
        <p>{sub}</p>
      </header>
      {children}
    </section>
  );
}

type Edge = "workStartMin" | "workEndMin" | "quietStartMin" | "quietEndMin";
const EDGES: { key: Edge; label: string; kind: "work" | "quiet" }[] = [
  { key: "quietEndMin", label: "quiet ends", kind: "quiet" },
  { key: "workStartMin", label: "work starts", kind: "work" },
  { key: "workEndMin", label: "work ends", kind: "work" },
  { key: "quietStartMin", label: "quiet starts", kind: "quiet" },
];

/** The day as a strip you can pull into shape: work in butter, quiet shaded, a red tick for now. */
function DayBar({
  s,
  now,
  onDraft,
  onSet,
}: {
  s: Settings;
  now: Date;
  /** while pulling: shown everywhere, not saved yet */
  onDraft: (p: Partial<Settings> | null) => void;
  onSet: (p: Partial<Settings>) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<Edge | null>(null);
  const pct = (m: number) => `${(m / 1440) * 100}%`;
  const span = (a: number, b: number) =>
    a <= b
      ? [[a, b]]
      : [
          [a, 1440],
          [0, b],
        ];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  // work can't be shorter than an hour or turn inside out; quiet hours may wrap past midnight
  const fit = (k: Edge, m: number) => {
    const v = Math.max(0, Math.min(1425, Math.round(m / 15) * 15));
    if (k === "workStartMin") return Math.min(v, s.workEndMin - 60);
    if (k === "workEndMin") return Math.max(v, s.workStartMin + 60);
    if (k === "quietStartMin") return v === s.quietEndMin ? v + 15 : v;
    return v === s.quietStartMin ? v - 15 : v;
  };
  return (
    <div className="daybar">
      <div className="track" ref={track}>
        {span(s.quietStartMin, s.quietEndMin).map(([a, b], i) => (
          <i key={`q${i}`} className="quiet" style={{ left: pct(a), width: pct(b - a) }} />
        ))}
        <i className="work" style={{ left: pct(s.workStartMin), width: pct(s.workEndMin - s.workStartMin) }} />
        <b className="now" style={{ left: pct(nowMin) }} />
        {EDGES.map((e) => (
          <button
            key={e.key}
            className={`edge ${e.kind} ${held === e.key ? "held" : ""}`}
            style={{ left: pct(s[e.key]) }}
            role="slider"
            aria-label={e.label}
            aria-valuemin={0}
            aria-valuemax={1439}
            aria-valuenow={s[e.key]}
            aria-valuetext={fmtMinutes(s[e.key])}
            onPointerDown={(ev) => {
              ev.currentTarget.setPointerCapture(ev.pointerId);
              setHeld(e.key);
            }}
            onPointerMove={(ev) => {
              if (held !== e.key) return;
              const r = track.current!.getBoundingClientRect();
              onDraft({ [e.key]: fit(e.key, ((ev.clientX - r.left) / r.width) * 1440) });
            }}
            onPointerUp={() => {
              if (held !== e.key) return;
              setHeld(null);
              onSet({ [e.key]: s[e.key] });
            }}
            onPointerCancel={() => {
              setHeld(null);
              onDraft(null);
            }}
            onKeyDown={(ev) => {
              const by = ev.key === "ArrowRight" ? 15 : ev.key === "ArrowLeft" ? -15 : 0;
              if (!by) return;
              ev.preventDefault();
              onSet({ [e.key]: fit(e.key, s[e.key] + by) });
            }}
          >
            <em>
              {e.label} {fmtMinutes(s[e.key])}
            </em>
          </button>
        ))}
      </div>
      <div className="ticks" aria-hidden>
        {["12 am", "6 am", "12 pm", "6 pm", "12 am"].map((t, i) => (
          <span key={i} style={{ left: `${i * 25}%` }}>
            {t}
          </span>
        ))}
      </div>
      <p className="daysay">{dayInWords(s)}</p>
    </div>
  );
}

/** What these hours mean for water and stretches, which run from quiet to quiet. */
function dayInWords(s: Settings): string {
  const awake = (s.quietStartMin - s.quietEndMin + 1440) % 1440 || 1440;
  const h = Math.round((awake / 60) * 2) / 2;
  const glasses = Math.max(1, Math.floor(awake / 120));
  return `${h} hours between quiet and quiet. room for ${glasses} ${glasses === 1 ? "glass" : "glasses"} of water, to begin with.`;
}

const SHOWN_DOODLES = [
  { name: "cassette-tape", size: 78, x: "40%", y: 14, rot: -9 },
  { name: "ghost", size: 60, x: "63%", y: 50, rot: 8 },
  { name: "cherries", size: 66, x: "82%", y: 12, rot: 5 },
];

/** A piece of the wall: the doodles come and go as they're switched. */
function WallPeek({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button className={`dwall ${on ? "on" : ""}`} aria-pressed={on} onClick={onToggle}>
      <span className="dnote hand">a note</span>
      {SHOWN_DOODLES.map((d, i) => (
        <span key={d.name} className="dspot" style={{ left: d.x, top: d.y, transitionDelay: `${i * 60}ms` }}>
          <Pressed index={90 + i} spot={{ x: 0, y: 0, size: d.size, name: d.name, rot: d.rot }} animate={false} hidden={false} />
        </span>
      ))}
      <em>{on ? "your wall. doodles sit behind your notes, new ones every day" : "your wall, plain"}</em>
    </button>
  );
}

/** Your screen, small. Press a corner and the note lands there, on the paper you picked. */
function ScreenPeek({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  return (
    <div className="peek" role="radiogroup" aria-label="where notes arrive">
      <div className="pk-bar" aria-hidden />
      <div className="pk-win" aria-hidden>
        <i />
        <i />
        <i />
      </div>
      {(["top-left", "top-right"] as const).map((c) => (
        <button key={c} role="radio" aria-checked={s.arrive === c} aria-label={c.replace("-", " ")} className={`pk-slot ${c}`} onClick={() => set({ arrive: c })} />
      ))}
      <motion.div
        key={`${s.arrive}-${s.defaultPaper}`}
        className={`pk-note ${s.arrive}`}
        initial={{ y: -90, rotate: -12 }}
        animate={{ y: 0, rotate: 0 }}
        transition={{ type: "spring", stiffness: 240, damping: 15 }}
      >
        <Paper paper={s.defaultPaper} color="butter" look={PEEK_LOOK}>
          <h3 className="hand">drink water</h3>
        </Paper>
      </motion.div>
    </div>
  );
}
const PEEK_LOOK: NoteLook = { tilt: -2, tapeX: 50, tapeW: 44, tapeAngle: -3, tearSeed: 11, hold: "tape", pinColor: "#d2553f" };

const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** "monday to friday", "monday, wednesday and friday", "every day" */
function sayDays(days: number[]): string {
  const at = ORDER.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0);
  const name = (i: number) => DAY_NAMES[ORDER[i]];
  if (at.length === 7) return "every day";
  if (!at.length) return "no days at all";
  if (at.length > 2 && at[at.length - 1] - at[0] === at.length - 1) return `${name(at[0])} to ${name(at[at.length - 1])}`;
  const names = at.map(name);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** A phrase in the letter you can press to say it another way. */
function Say({ children, onClick, label, open }: { children: ReactNode; onClick: () => void; label: string; open?: boolean }) {
  return (
    <button className={`say-it ${open ? "open" : ""}`} onClick={onClick} aria-label={label} title={label}>
      {children}
    </button>
  );
}

const PAPER_NAMES: Record<Settings["defaultPaper"], string> = { sticky: "sticky notes", notebook: "notebook pages", grid: "graph paper", kraft: "brown kraft", card: "index cards" };

/** Every choice that's about the person, written as a letter to Stickies. The underlined words change when pressed. */
function Letter({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const [days, setDays] = useState(false);
  const [paper, setPaper] = useState(false);
  return (
    <div className="letter">
      <p>dear stickies,</p>
      <p>
        i&apos;m{" "}
        <span className="say-size">
          <span aria-hidden>{s.name || "your name"}</span>
          <input size={1} className="say-name" value={s.name} placeholder="your name" aria-label="your name" maxLength={40} onChange={(e) => set({ name: e.target.value })} />
        </span>
        . i work{" "}
        <span className="anchor">
          <Say label="change work days" open={days} onClick={() => setDays((o) => !o)}>
            {sayDays(s.workingDays)}
          </Say>
          <Popover open={days} onClose={() => setDays(false)} className="say-pop">
            <div className="days">
              {ORDER.map((d) => (
                <button
                  key={d}
                  className={s.workingDays.includes(d) ? "on" : ""}
                  aria-pressed={s.workingDays.includes(d)}
                  aria-label={DAY_NAMES[d]}
                  onClick={() => set({ workingDays: s.workingDays.includes(d) ? s.workingDays.filter((x) => x !== d) : [...s.workingDays, d] })}
                >
                  {DAY_LETTERS[d]}
                </button>
              ))}
            </div>
          </Popover>
        </span>
        , from <TimeField variant="hand" label="work starts" value={s.workStartMin} onChange={(m) => m < s.workEndMin && set({ workStartMin: m })} /> to{" "}
        <TimeField variant="hand" label="work ends" value={s.workEndMin} onChange={(m) => m > s.workStartMin && set({ workEndMin: m })} />.
      </p>
      <p>
        leave me be from <TimeField variant="hand" label="quiet starts" value={s.quietStartMin} onChange={(m) => m !== s.quietEndMin && set({ quietStartMin: m })} /> to{" "}
        <TimeField variant="hand" label="quiet ends" value={s.quietEndMin} onChange={(m) => m !== s.quietStartMin && set({ quietEndMin: m })} />.
      </p>
      <p>
        put my notes in the{" "}
        <Say label="change the corner" onClick={() => set({ arrive: s.arrive === "top-right" ? "top-left" : "top-right" })}>
          {s.arrive === "top-right" ? "top right" : "top left"}
        </Say>{" "}
        of my screen, on{" "}
        <span className="anchor">
          <Say label="change the paper" open={paper} onClick={() => setPaper((o) => !o)}>
            {PAPER_NAMES[s.defaultPaper]}
          </Say>
          <Popover open={paper} onClose={() => setPaper(false)} className="say-pop">
            <PaperPicker size="md" value={s.defaultPaper} onChange={(p) => set({ defaultPaper: p })} />
          </Popover>
        </span>
        ,{" "}
        <Say
          label="change the sound"
          onClick={() => {
            set({ sound: !s.sound });
            if (!s.sound) play("arrive");
          }}
        >
          {s.sound ? "with a little paper sound" : "without a sound"}
        </Say>
        .
      </p>
      <p>
        my wall looks better{" "}
        <Say label="switch the wall's doodles" onClick={() => set({ doodles: !s.doodles })}>
          {s.doodles ? "with doodles" : "plain"}
        </Say>
        .{" "}
        <Say label="switch learning" onClick={() => set({ learn: s.learn === false })}>
          {s.learn !== false ? "get to know my days" : "don't guess, stick to the clock"}
        </Say>
        , and{" "}
        <Say label="switch starting with the computer" onClick={() => set({ launchAtLogin: !s.launchAtLogin })}>
          {s.launchAtLogin ? "be there when my computer starts" : "wait until i open you"}
        </Say>
        .
      </p>
      <p className="sign">{s.name || "me"}</p>
    </div>
  );
}

/** What it has picked up so far, and a way to make it forget. */
function Noticed({ s, now, set }: { s: Settings; now: Date; set: (p: Partial<Settings>) => void }) {
  const notes = useNotes();
  const [sure, setSure] = useState(false);
  const day = now.toDateString();
  const list = useMemo(() => noticed(notes, new Date(), s), [notes, s, day]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = s.learn !== false;
  return (
    <Card title="what i've noticed" sub={on ? "from what you finish and what you put off. it never leaves this computer." : "not looking. habits come back exactly when they say."}>
      {on && (
        <>
          <ul className="seen">
            {list.length ? (
              list.map((t, i) => (
                <motion.li key={t} className="hand" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.07 }}>
                  {t}
                </motion.li>
              ))
            ) : (
              <li className="hand none">nothing yet. give me a few days.</li>
            )}
          </ul>
          {list.length > 0 && (
            <div className="forget">
              {sure ? (
                <>
                  <span>start over? your notes and Crumpled stay.</span>
                  <button className="btn ghost" onClick={() => setSure(false)}>
                    no
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      set({ learnFrom: Math.floor(Date.now() / 60_000) });
                      setSure(false);
                    }}
                  >
                    start over
                  </button>
                </>
              ) : (
                <button className="btn ghost" onClick={() => setSure(true)}>
                  forget all this
                </button>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

export default function SettingsPage() {
  const saved = useSettings();
  // hours being pulled on the strip: the whole page follows before they're saved
  const [draft, setDraft] = useState<Partial<Settings> | null>(null);
  const s = saved && draft ? { ...saved, ...draft } : saved;
  const now = useNow(30_000);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const upd = useUpdates();

  useEffect(() => {
    void api.info().then(setInfo);
  }, []);

  if (!s)
    return (
      <Shell view="settings">
        <div />
      </Shell>
    );
  const set = (p: Partial<Settings>) => void api.setSettings(p).then(() => setDraft(null));
  const pausedUntil =
    s.pausedUntil && new Date(s.pausedUntil) > now
      ? new Date(s.pausedUntil)
      : null;
  const pauseFor = (mins: number | "day") => {
    const until =
      mins === "day"
        ? new Date(new Date(now).setHours(23, 59, 0, 0))
        : new Date(+now + mins * 60_000);
    set({ pausedUntil: until.toISOString() });
  };
  const fromDaybook = async () => {
    const p = await api.daybookProfile();
    if (p)
      set({
        name: p.name.split(" ")[0].toLowerCase() || s.name,
        workingDays: p.workingDays,
        workStartMin: p.workStartMin,
        workEndMin: p.workEndMin,
        profileSource: "daybook",
      });
  };
  const shortcut =
    info?.platform === "darwin"
      ? ["⌘", "⇧", "Space"]
      : ["Ctrl", "Shift", "Space"];

  return (
    <Shell view="settings">
      <ScrollArea className="wall-scroll">
      <main className="wall settings-wall">
        {s.doodles && <GapDoodles scope="settings" max={4} />}
        <header>
          <div>
            <h1>settings</h1>
            <div className="sub">press any underlined words to change them. it saves as you go</div>
          </div>
        </header>
        <div className="settings">
          <div className="scol">
            <Letter s={s} set={set} />
            <div className="pull">
              <div className="pull-h">
                <h2 className="hand">your day</h2>
                <span>pull an edge to change it</span>
              </div>
              <DayBar s={s} now={now} onDraft={setDraft} onSet={set} />
            </div>
            <Card title="right now" sub="when you need it quiet, or quick">
              <Row
                k="pause notes"
                sub={
                  pausedUntil
                    ? `paused until ${fmtTime(pausedUntil)}`
                    : "for a meeting or deep work. presenting pauses on its own."
                }
              >
                {pausedUntil ? (
                  <button
                    className="btn p"
                    onClick={() => set({ pausedUntil: null })}
                  >
                    resume now
                  </button>
                ) : (
                  <span className="pauses">
                    <button className="chip" onClick={() => pauseFor(30)}>
                      30 min
                    </button>
                    <button className="chip" onClick={() => pauseFor(60)}>
                      1 hour
                    </button>
                    <button className="chip" onClick={() => pauseFor("day")}>
                      rest of today
                    </button>
                  </span>
                )}
              </Row>
              <Row
                k="quick note"
                sub={
                  info && !info.shortcutOk
                    ? "another app is using this shortcut"
                    : "from anywhere, even when stickies is hidden"
                }
              >
                <span className="keys sm">
                  {shortcut.map((k) => (
                    <kbd key={k}>{k}</kbd>
                  ))}
                </span>
              </Row>
              <Row
                k="copy from Daybook"
                sub="name, days and hours. read-only: nothing changes in Daybook."
              >
                <button className="btn" onClick={() => void fromDaybook()}>
                  copy
                </button>
              </Row>
            </Card>
          </div>

          <div className="scol">
            <div className="peeks">
              <ScreenPeek s={s} set={set} />
              <WallPeek on={s.doodles} onToggle={() => set({ doodles: !s.doodles })} />
            </div>
            <Noticed s={s} now={now} set={set} />
            <Backup />

            <Card title="system" sub="the boring but important bits">
              <Row k={`version ${upd?.current ?? info?.version ?? ""}`} sub={updateLabel(upd)}>
                <Link href="/updates/" className={`btn${hasNew(upd) ? " p" : ""}`}>
                  {hasNew(upd) ? `see ${upd?.next}` : "updates"}
                </Link>
              </Row>
              <Row k="something feels off?" sub="opens Gmail with the email written, just add your words">
                <button className="btn" onClick={() => void api.feedback()}>
                  send feedback
                </button>
              </Row>
            </Card>
          </div>
        </div>
      </main>
      </ScrollArea>
    </Shell>
  );
}

/** Save every note to one file, and bring them back on a new laptop. */
function Backup() {
  const [msg, setMsg] = useState<string | null>(null);
  const [pick, setPick] = useState<PickResult | null>(null);
  const [busy, setBusy] = useState(false);
  const day = (iso?: string) =>
    iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "an old backup";
  const plural = (n = 0) => `${n} note${n === 1 ? "" : "s"}`;
  const save = async () => {
    setMsg(null);
    const r = await api.exportData();
    if (r?.ok) setMsg(`saved ${plural(r.notes)}${r.path ? ` to ${r.path.split(/[\\/]/).pop()}` : ""}`);
    else if (!r?.canceled) setMsg("couldn’t save the backup. try another folder?");
  };
  const open = async () => {
    setMsg(null);
    const r = await api.pickBackup();
    if (r?.ok) setPick(r);
    else if (!r?.canceled) setMsg(r?.reason ?? "that file isn’t a stickies backup");
  };
  const restore = async () => {
    setBusy(true);
    const r = await api.restoreBackup();
    setBusy(false);
    setPick(null);
    setMsg(r?.ok ? `restored ${plural(r.notes)}. your old wall is kept in a safety copy` : "couldn’t restore that backup");
  };
  const keep = () => {
    void api.cancelRestore();
    setPick(null);
  };
  return (
    <Card title="your notes" sub="one file, for a new laptop or just in case">
      <Row k="save a backup" sub="every note and setting, in one file">
        <button className="btn" onClick={() => void save()}>save backup…</button>
      </Row>
      <Row k="restore from a backup" sub="replaces what’s on your wall now">
        <button className="btn" onClick={() => void open()} disabled={!!pick}>choose file…</button>
      </Row>
      {pick && (
        <motion.div className="restore-ask" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
          <p>
            swap your {plural(pick.current)} for the {plural(pick.notes)} from {day(pick.exportedAt)}?
          </p>
          <div>
            <button className="btn" onClick={keep} disabled={busy}>keep mine</button>
            <button className="btn p" onClick={() => void restore()} disabled={busy}>{busy ? "restoring…" : "replace"}</button>
          </div>
        </motion.div>
      )}
      {msg && <p className="backup-msg">{msg}</p>}
    </Card>
  );
}

function updateLabel(u: UpdateInfo | null) {
  if (!u) return "";
  switch (u.phase) {
    case "checking":
    case "idle":
      return "checking…";
    case "none":
      return "you’re on the newest version";
    case "downloading":
      return `downloading ${u.next} · ${u.percent ?? 0}%`;
    case "available":
      return `${u.next} is here`;
    case "ready":
      return `${u.next} is ready, restart to update`;
    case "error":
      return "couldn’t check just now";
    case "off":
      return "development build, doesn’t check";
    default:
      return "";
  }
}
