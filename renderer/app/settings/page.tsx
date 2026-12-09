'use client';

import { useEffect, useState } from 'react';
import { play } from '@/lib/sound';
import { api, hhmmToMin, minToHHMM, useSettings, type AppInfo, type UpdateInfo } from '@/lib/api';
import { Shell } from '@/components/Shell';
import { PAPERS, type Settings } from '@shared/types';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function SettingsPage() {
  const s = useSettings();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [upd, setUpd] = useState<UpdateInfo | null>(null);

  useEffect(() => {
    void api.info().then(setInfo);
    void api.updateState().then(setUpd);
    return api.on('updates:state', (u) => setUpd((prev) => ({ ...prev, ...(u as UpdateInfo) })));
  }, []);

  if (!s) return null;
  const set = (p: Partial<Settings>) => void api.setSettings(p);
  const paused = !!s.pausedUntil && new Date(s.pausedUntil) > new Date();

  const fromDaybook = async () => {
    const p = await api.daybookProfile();
    if (p) set({ name: p.name.split(' ')[0].toLowerCase() || s.name, workingDays: p.workingDays, workStartMin: p.workStartMin, workEndMin: p.workEndMin, profileSource: 'daybook' });
  };

  return (
    <Shell view="settings">
      <main className="wall">
        <header>
          <h1>settings</h1>
        </header>
        <div className="settings">
          <section className="card">
            <h2>you</h2>
            <div className="srow">
              <span className="k">name</span>
              <input type="text" value={s.name} onChange={(e) => set({ name: e.target.value })} />
            </div>
            <div className="srow">
              <span className="note-s">name and work hours can be copied from Daybook (read-only, nothing is changed there).</span>
              <button className="btn" onClick={() => void fromDaybook()}>copy from Daybook</button>
            </div>
          </section>

          <section className="card">
            <h2>work hours</h2>
            <div className="srow">
              <span className="k">days</span>
              <div className="days">
                {ORDER.map((d) => (
                  <button key={d} className={s.workingDays.includes(d) ? 'on' : ''} onClick={() => set({ workingDays: s.workingDays.includes(d) ? s.workingDays.filter((x) => x !== d) : [...s.workingDays, d] })}>
                    {DAY_LETTERS[d]}
                  </button>
                ))}
              </div>
            </div>
            <div className="srow">
              <span className="k">from → to</span>
              <span>
                <input type="time" value={minToHHMM(s.workStartMin)} onChange={(e) => set({ workStartMin: hhmmToMin(e.target.value) })} /> →{' '}
                <input type="time" value={minToHHMM(s.workEndMin)} onChange={(e) => set({ workEndMin: hhmmToMin(e.target.value) })} />
              </span>
            </div>
            <div className="srow">
              <span className="k">quiet hours</span>
              <span>
                <input type="time" value={minToHHMM(s.quietStartMin)} onChange={(e) => set({ quietStartMin: hhmmToMin(e.target.value) })} /> →{' '}
                <input type="time" value={minToHHMM(s.quietEndMin)} onChange={(e) => set({ quietEndMin: hhmmToMin(e.target.value) })} />
              </span>
            </div>
          </section>

          <section className="card">
            <h2>notes</h2>
            <div className="srow">
              <span className="k">default paper</span>
              <div className="papers">
                {PAPERS.map((p) => (
                  <button key={p} className={`sw-${p} ${s.defaultPaper === p ? 'on' : ''}`} title={p} aria-label={p} onClick={() => set({ defaultPaper: p })} />
                ))}
              </div>
            </div>
            <div className="srow">
              <span className="k">notes arrive</span>
              <select value={s.arrive} onChange={(e) => set({ arrive: e.target.value as Settings['arrive'] })}>
                <option value="top-right">top-right</option>
                <option value="top-left">top-left</option>
              </select>
            </div>
            <div className="srow">
              <span className="k">paper sounds <span className="note-s">· real recordings, quiet, never in quiet hours or while presenting</span></span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {s.sound && (
                  <button className="btn" onClick={() => play('arrive')}>
                    hear it
                  </button>
                )}
                <button className={`tg ${s.sound ? 'on' : ''}`} role="switch" aria-checked={s.sound} onClick={() => { set({ sound: !s.sound }); if (!s.sound) play('arrive'); }}>
                  <i />
                </button>
              </span>
            </div>
            <div className="srow">
              <span className="k">pause notes (presenting, deep work)</span>
              {paused ? (
                <button className="btn" onClick={() => set({ pausedUntil: null })}>resume now</button>
              ) : (
                <button className="btn" onClick={() => set({ pausedUntil: new Date(Date.now() + 3600_000).toISOString() })}>pause 1 hour</button>
              )}
            </div>
            <div className="srow">
              <span className="k">quick note shortcut</span>
              <span>
                <kbd>{info?.platform === 'darwin' ? '⌘⇧Space' : 'Ctrl+Shift+Space'}</kbd>{' '}
                {info && !info.shortcutOk && <span className="note-s">· another app is using it</span>}
              </span>
            </div>
          </section>

          <section className="card">
            <h2>system</h2>
            <div className="srow">
              <span className="k">start with my computer</span>
              <button className={`tg ${s.launchAtLogin ? 'on' : ''}`} role="switch" aria-checked={s.launchAtLogin} onClick={() => set({ launchAtLogin: !s.launchAtLogin })}>
                <i />
              </button>
            </div>
            <div className="srow">
              <span className="k">version {info?.version}</span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="note-s">{updateLabel(upd)}</span>
                {upd?.status === 'ready' || upd?.status === 'available' ? (
                  <button className="btn p" onClick={() => void api.installUpdate()}>
                    {upd.status === 'ready' && upd.canInstallInPlace ? 'restart & install' : 'download new version'}
                  </button>
                ) : (
                  <button className="btn" onClick={() => void api.checkUpdates().then(setUpd)}>check for updates</button>
                )}
              </span>
            </div>
            <div className="srow">
              <span className="k">something feels off?</span>
              <button className="btn" onClick={() => void api.feedback()}>send feedback</button>
            </div>
          </section>
        </div>
      </main>
    </Shell>
  );
}

function updateLabel(u: UpdateInfo | null) {
  if (!u) return '';
  switch (u.status) {
    case 'checking': return 'checking…';
    case 'none': return 'you’re up to date';
    case 'downloading': return `downloading ${u.version} ${u.percent ?? 0}%`;
    case 'available': return `${u.version} is out`;
    case 'ready': return `${u.version} ready`;
    case 'error': return 'couldn’t check right now';
    default: return '';
  }
}
