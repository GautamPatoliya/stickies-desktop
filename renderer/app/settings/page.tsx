"use client";

import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { play } from "@/lib/sound";
import {
  api,
  fmtTime,
  useNow,
  useSettings,
  type AppInfo,
  type UpdateInfo,
  type PickResult,
} from "@/lib/api";
import { Shell } from "@/components/Shell";
import { GapDoodles } from "@/components/Doodles";
import { PaperPicker } from "@/components/PaperPicker";
import { TimeField } from "@/components/When";
import type { Settings } from "@shared/types";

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

function Toggle({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      className={`tg ${on ? "on" : ""}`}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    >
      <i />
    </button>
  );
}

/** The day as a strip: work hours in butter, quiet hours shaded, a red tick for now. */
function DayBar({ s, now }: { s: Settings; now: Date }) {
  const pct = (m: number) => `${(m / 1440) * 100}%`;
  const span = (a: number, b: number) =>
    a <= b
      ? [[a, b]]
      : [
          [a, 1440],
          [0, b],
        ];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return (
    <div className="daybar" aria-hidden>
      <div className="track">
        {span(s.quietStartMin, s.quietEndMin).map(([a, b], i) => (
          <motion.i
            key={`q${i}`}
            className="quiet"
            initial={false}
            animate={{ left: pct(a), width: pct(b - a) }}
            transition={spring}
          />
        ))}
        {span(s.workStartMin, s.workEndMin).map(([a, b], i) => (
          <motion.i
            key={`w${i}`}
            className="work"
            initial={false}
            animate={{ left: pct(a), width: pct(b - a) }}
            transition={spring}
          />
        ))}
        <b className="now" style={{ left: pct(nowMin) }} />
      </div>
      <div className="ticks">
        {["12 am", "6 am", "12 pm", "6 pm", "12 am"].map((t, i) => (
          <span key={i} style={{ left: `${i * 25}%` }}>
            {t}
          </span>
        ))}
      </div>
      <div className="legend">
        <span>
          <i className="work" /> work: notes come
        </span>
        <span>
          <i className="quiet" /> quiet: notes wait for morning
        </span>
        <span>
          <i className="nowdot" /> now
        </span>
      </div>
    </div>
  );
}

/** A tiny screen; the note sits in the corner you pick. */
function CornerPicker({
  value,
  onChange,
}: {
  value: Settings["arrive"];
  onChange: (v: Settings["arrive"]) => void;
}) {
  return (
    <div className="corner" role="radiogroup" aria-label="where notes arrive">
      <div className="bar" />
      {(["top-left", "top-right"] as const).map((c) => (
        <button
          key={c}
          role="radio"
          aria-checked={value === c}
          aria-label={c.replace("-", " ")}
          className={`slot ${c} ${value === c ? "on" : ""}`}
          onClick={() => onChange(c)}
        >
          {value === c && (
            <motion.i
              layoutId="corner-note"
              transition={{ type: "spring", stiffness: 380, damping: 22 }}
            />
          )}
        </button>
      ))}
    </div>
  );
}

export default function SettingsPage() {
  const s = useSettings();
  const now = useNow(30_000);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [upd, setUpd] = useState<UpdateInfo | null>(null);

  useEffect(() => {
    void api.info().then(setInfo);
    void api.updateState().then(setUpd);
    return api.on("updates:state", (u) =>
      setUpd((prev) => ({ ...prev, ...(u as UpdateInfo) })),
    );
  }, []);

  if (!s)
    return (
      <Shell view="settings">
        <main className="wall" />
      </Shell>
    );
  const set = (p: Partial<Settings>) => void api.setSettings(p);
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
      <main className="wall settings-wall">
        {s.doodles && <GapDoodles scope="settings" max={4} />}
        <header>
          <div>
            <h1>settings</h1>
            <div className="sub">everything saves as you go</div>
          </div>
        </header>
        <div className="settings">
          <div className="scol">
            <Card title="you" sub="how stickies talks to you">
              <Row
                k="name"
                sub={
                  s.profileSource === "daybook"
                    ? "copied from Daybook"
                    : "used in greetings"
                }
              >
                <input
                  className="hand-input"
                  value={s.name}
                  placeholder="your name"
                  onChange={(e) => set({ name: e.target.value })}
                />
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

            <Card
              title="your day"
              sub="notes only come in work hours. quiet hours hold everything till morning."
            >
              <Row k="work days">
                <div className="days">
                  {ORDER.map((d) => (
                    <button
                      key={d}
                      className={s.workingDays.includes(d) ? "on" : ""}
                      onClick={() =>
                        set({
                          workingDays: s.workingDays.includes(d)
                            ? s.workingDays.filter((x) => x !== d)
                            : [...s.workingDays, d],
                        })
                      }
                    >
                      {DAY_LETTERS[d]}
                    </button>
                  ))}
                </div>
              </Row>
              <Row k="work hours">
                <span className="range">
                  <TimeField
                    label="work starts"
                    value={s.workStartMin}
                    onChange={(m) => set({ workStartMin: m })}
                    align="right"
                  />
                  <span className="to">to</span>
                  <TimeField
                    label="work ends"
                    value={s.workEndMin}
                    onChange={(m) => set({ workEndMin: m })}
                    align="right"
                  />
                </span>
              </Row>
              <Row k="quiet hours">
                <span className="range">
                  <TimeField
                    label="quiet starts"
                    value={s.quietStartMin}
                    onChange={(m) => set({ quietStartMin: m })}
                    align="right"
                  />
                  <span className="to">to</span>
                  <TimeField
                    label="quiet ends"
                    value={s.quietEndMin}
                    onChange={(m) => set({ quietEndMin: m })}
                    align="right"
                  />
                </span>
              </Row>
              <DayBar s={s} now={now} />
            </Card>
          </div>

          <div className="scol">
            <Card title="notes" sub="how they look and where they land">
              <Row
                k="default paper"
                sub="you can still pick another for any note"
              >
                <PaperPicker
                  size="md"
                  value={s.defaultPaper}
                  onChange={(p) => set({ defaultPaper: p })}
                />
              </Row>
              <Row
                k="notes arrive"
                sub={
                  s.arrive === "top-right"
                    ? "top right of your screen"
                    : "top left of your screen"
                }
              >
                <CornerPicker
                  value={s.arrive}
                  onChange={(a) => set({ arrive: a })}
                />
              </Row>
              <Row
                k="paper sounds"
                sub="real recordings, quiet. never in quiet hours, Focus or while presenting."
              >
                {s.sound && (
                  <button className="btn ghost" onClick={() => play("arrive")}>
                    hear it
                  </button>
                )}
                <Toggle
                  label="paper sounds"
                  on={s.sound}
                  onChange={(v) => {
                    set({ sound: v });
                    if (v) play("arrive");
                  }}
                />
              </Row>
              <Row
                k="doodles on the wall"
                sub="soft drawings pressed into empty spots, a new set each day."
              >
                <Toggle
                  label="doodles on the wall"
                  on={s.doodles}
                  onChange={(v) => set({ doodles: v })}
                />
              </Row>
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
            </Card>

            <Backup />

            <Card title="system" sub="the boring but important bits">
              <Row k="start with my computer">
                <Toggle
                  label="start with my computer"
                  on={s.launchAtLogin}
                  onChange={(v) => set({ launchAtLogin: v })}
                />
              </Row>
              <Row k={`version ${info?.version ?? ""}`} sub={updateLabel(upd)}>
                {upd?.status === "ready" || upd?.status === "available" ? (
                  <button
                    className="btn p"
                    onClick={() => void api.installUpdate()}
                  >
                    {upd.status === "ready" && upd.canInstallInPlace
                      ? "restart & install"
                      : "download new version"}
                  </button>
                ) : (
                  <button
                    className="btn"
                    disabled={upd?.status === "checking"}
                    onClick={() => void api.checkUpdates().then(setUpd)}
                  >
                    check for updates
                  </button>
                )}
              </Row>
              <Row k="something feels off?" sub="opens an email draft">
                <button className="btn" onClick={() => void api.feedback()}>
                  send feedback
                </button>
              </Row>
            </Card>
          </div>
        </div>
      </main>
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
  switch (u.status) {
    case "checking":
      return "checking…";
    case "none":
      return "you’re up to date";
    case "downloading":
      return `downloading ${u.version} · ${u.percent ?? 0}%`;
    case "available":
      return `${u.version} is out`;
    case "ready":
      return `${u.version} is ready`;
    case "error":
      return "couldn’t check right now";
    default:
      return "";
  }
}
