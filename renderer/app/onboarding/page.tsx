'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { api } from '@/lib/api';
import { TimeField } from '@/components/When';
import { ScrollArea } from '@/components/ScrollArea';
import { Splash } from '@/components/Splash';
import { Paper } from '@/components/Paper';
import { useMacClass } from '@/components/Shell';
import { randomLook, rng } from '@shared/look';
import { parseInput } from '@shared/parse';
import { firstDue, STARTERS } from '@shared/starters';
import type { DaybookProfile } from '@shared/types';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function Page() {
  return (
    <>
      <Splash />
      <Onboarding />
    </>
  );
}

/** First launch: hello → workday → starter notes → try it once. Under a minute, every step skippable. */
function Onboarding() {
  const router = useRouter();
  const mac = useMacClass();
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [profile, setProfile] = useState<DaybookProfile | null>(null);
  const [name, setName] = useState('');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [start, setStart] = useState(600);
  const [end, setEnd] = useState(1140);
  const [quiet, setQuiet] = useState(1320);
  const [picks, setPicks] = useState(() => Object.fromEntries(STARTERS.map((s) => [s.id, s.on])));
  const [tryText, setTryText] = useState('');
  const [stuck, setStuck] = useState(false);
  const [toggles, setToggles] = useState({ login: true, sound: false, right: true });
  const [isMacKeys, setMacKeys] = useState(false);
  const looks = useMemo(() => Object.fromEntries([...STARTERS.map((s) => s.id), 'hello', 'day', 'try'].map((k) => [k, randomLook(rng([...k].reduce((h, c) => h * 31 + c.charCodeAt(0), 7)))])), []);

  useEffect(() => {
    setMacKeys(window.stickies?.platform === 'darwin');
    void api.daybookProfile().then((p) => {
      if (!p) return;
      setProfile(p);
      if (p.name) setName(p.name.split(' ')[0].toLowerCase());
      setDays(p.workingDays);
      setStart(p.workStartMin);
      setEnd(p.workEndMin);
    });
  }, []);

  const go = (n: number) => {
    setDir(n > step ? 1 : -1);
    setStep(Math.max(0, Math.min(3, n)));
  };

  const finish = async () => {
    const saved = await api.setSettings({
      name: name.trim(),
      workingDays: days,
      workStartMin: start,
      workEndMin: end,
      quietStartMin: quiet,
      launchAtLogin: toggles.login,
      sound: toggles.sound,
      arrive: toggles.right ? 'top-right' : 'top-left',
      profileSource: profile ? 'daybook' : 'manual',
      onboarded: true,
    });
    for (const s of STARTERS.filter((x) => picks[x.id])) {
      await api.createNote({ text: s.text, dueAt: firstDue(s, saved).toISOString(), repeat: s.repeat, workOnly: s.workOnly, color: s.color });
    }
    router.replace('/');
  };

  const stickTry = async () => {
    const p = parseInput(tryText);
    if (!p.title) return;
    setStuck(true);
    await api.createNote({ text: p.title, dueAt: p.dueAt?.toISOString() ?? null, repeat: p.repeat, color: p.color });
  };

  return (
    <div className={`onb ${mac}`}>
      <div className="top drag">
        <div className="brand hand">stickies</div>
        <div className="dots">{[0, 1, 2, 3].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
        <button className="skip nodrag" onClick={() => go(3)}>skip setup</button>
      </div>

      <ScrollArea className="stage-scroll">
      <div className="stage">
        <AnimatePresence mode="wait" custom={dir}>
          <motion.section
            key={step}
            className="step"
            custom={dir}
            initial={{ opacity: 0, x: 50 * dir, rotate: dir }}
            animate={{ opacity: 1, x: 0, rotate: 0 }}
            exit={{ opacity: 0, x: -60 * dir, rotate: -2 * dir }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          >
            {step === 0 && (
              <>
                <div className="hello">
                  <Paper paper="sticky" color="butter" look={{ ...looks.hello, tilt: -2 }}>
                    <h1 className="hand">hey, i&apos;m stickies.</h1>
                    <div className="lead" style={{ textAlign: 'left', color: 'var(--ink)', opacity: 0.75, marginTop: 6 }}>
                      i&apos;ll keep the little things off your mind, so work gets your full head.
                    </div>
                    <div className="field">
                      <input value={name} placeholder="your name" onChange={(e) => setName(e.target.value)} autoFocus />
                      {profile?.name && <span className="from">from Daybook</span>}
                    </div>
                  </Paper>
                </div>
                <div className="lead">{profile?.name ? 'we found your name in Daybook. change it if you like.' : 'what should i call you?'}</div>
              </>
            )}

            {step === 1 && (
              <>
                <h1 className="hand">when do you work?</h1>
                <div className="day">
                  <Paper paper="notebook" color="butter" look={{ ...looks.day, tilt: 1.5 }}>
                    <div className="frow">
                      <span className="k">days</span>
                      <div className="days">
                        {ORDER.map((d) => (
                          <button key={d} className={days.includes(d) ? 'on' : ''} onClick={() => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))}>
                            {DAY_LETTERS[d]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="frow">
                      <span className="k">hours</span>
                      <TimeField variant="hand" label="work starts" value={start} onChange={setStart} />
                      →
                      <TimeField variant="hand" label="work ends" value={end} onChange={setEnd} />
                    </div>
                    <div className="frow">
                      <span className="k">quiet after</span>
                      <TimeField variant="hand" label="quiet after" value={quiet} onChange={setQuiet} />
                    </div>
                  </Paper>
                </div>
                <div className="lead">{profile ? 'copied from Daybook. ' : ''}work habits like water and stretch stay quiet outside these hours.</div>
              </>
            )}

            {step === 2 && (
              <>
                <h1 className="hand">pick your starter notes</h1>
                <div className="picks">
                  {STARTERS.map((s) => (
                    <motion.div
                      key={s.id}
                      className={`pick ${picks[s.id] ? '' : 'off'}`}
                      whileTap={{ scale: 0.95 }}
                      animate={{ rotate: picks[s.id] ? looks[s.id].tilt : 0, scale: picks[s.id] ? 1 : 0.96 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 18 }}
                      onClick={() => setPicks((p) => ({ ...p, [s.id]: !p[s.id] }))}
                    >
                      <Paper paper="sticky" color={s.color} look={looks[s.id]} tilt={false}>
                        <span className="plus">+ add</span>
                        <h3 className="hand">{s.text}</h3>
                        <div className="t">{s.when}</div>
                      </Paper>
                    </motion.div>
                  ))}
                  <div className="db">
                    <b>EOD update email</b>
                    <div>your end-of-day reminder stays in Daybook, so you won&apos;t get it twice.</div>
                    <span>✓ handled by Daybook</span>
                  </div>
                </div>
              </>
            )}

            {step === 3 && (
              <div className="try">
                <motion.div className="blank" animate={stuck ? { rotate: 3, scale: 1.03 } : { rotate: -2, scale: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 12 }}>
                  <Paper paper="sticky" color={tryText ? parseInput(tryText).color : 'butter'} look={looks.try} tilt={false}>
                    <div className="w">
                      {tryText}
                      {!stuck && <span className="caret" />}
                    </div>
                    <div className="t">{stuck ? 'stuck ✓ that’s it. notes will find you.' : tryText ? parseInput(tryText).summary : 'anywhere, anytime'}</div>
                  </Paper>
                </motion.div>
                <div>
                  <h1 className="hand" style={{ textAlign: 'left', fontSize: 40 }}>try it once</h1>
                  <div className="keys">
                    {(isMacKeys ? ['⌘', '⇧', 'Space'] : ['Ctrl', 'Shift', 'Space']).map((k) => <kbd key={k}>{k}</kbd>)}
                  </div>
                  <input
                    className="tryin"
                    placeholder="type anything, press enter"
                    value={tryText}
                    autoFocus
                    onChange={(e) => {
                      setTryText(e.target.value);
                      setStuck(false);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && tryText.trim() && !stuck && void stickTry()}
                  />
                  <div className="toggles">
                    <Toggle on={toggles.login} onClick={() => setToggles((t) => ({ ...t, login: !t.login }))}>start with my computer <small>(like Daybook)</small></Toggle>
                    <Toggle on={toggles.sound} onClick={() => setToggles((t) => ({ ...t, sound: !t.sound }))}>paper sounds</Toggle>
                    <Toggle on={toggles.right} onClick={() => setToggles((t) => ({ ...t, right: !t.right }))}>notes arrive top-right</Toggle>
                  </div>
                </div>
              </div>
            )}
          </motion.section>
        </AnimatePresence>
      </div>
      </ScrollArea>

      <div className="foot">
        <button className="back" style={{ visibility: step ? 'visible' : 'hidden' }} onClick={() => go(step - 1)}>← back</button>
        <button className="next" onClick={() => (step === 3 ? void finish() : go(step + 1))}>
          {step === 3 ? 'start using stickies' : 'next'}
        </button>
      </div>
    </div>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className={`tg ${on ? 'on' : ''}`} onClick={onClick} role="switch" aria-checked={on}>
      <i />
      <span>{children}</span>
    </button>
  );
}
