# CLAUDE.md — Stickies Desktop

**Product:** Stickies: paper reminders that land on the desktop. Companion to Daybook, for the same office colleagues.
**Stack:** Electron 35 + Next.js 15 static export + TypeScript + plain CSS + `motion` for springs. Built and released exactly like Daybook.
**Plan / design source:** `../reminders-app/PLAN.md`, approved look `../reminders-app/home-v1.1.html`, onboarding `../reminders-app/onboarding.html`.

## Map

| Path | Role |
|------|------|
| electron/main.ts | Windows (wall, overlay, capture), tray, global shortcut, IPC |
| electron/scheduler.ts | waiting → due, catch-up after sleep |
| electron/updater.ts | electron-updater + GitHub Releases (Mac: .dmg + Terminal line, never fake install). Release notes = CHANGELOG.md, see docs/RELEASING.md |
| electron/daybook.ts | read-only Daybook profile (name, days, hours) |
| electron/static-server.ts | serves renderer/out on **41773** (dev uses the same port) |
| shared/sense.ts, greet.ts | learned rhythm (habit goals and timing, hunches, what's noticed) and the changing greeting. Computed on the spot from local notes; a time someone chose is never moved |
| shared/ | types, parse (plain language), recur, notes, store, starters + `core.test.ts` |
| renderer/app | `/` wall, `/overlay`, `/capture`, `/onboarding`, `/settings` |
| renderer/lib/api.ts | typed bridge; in a plain browser it uses an in-memory mock (`?due=N` previews desktop notes) |

## Commands

```bash
npm install
npm run dev        # next dev on 41773 + Electron
npm run typecheck
npm test           # shared core tests
npm run build
npm run dist:win   # NSIS
npm run dist:mac   # dmg + zip
```

Test runs against throwaway data: `STICKIES_USER_DATA=/tmp/x electron .` (login item is only registered by the packaged app).

## Rules

* Feeling first: paper, not app. Keep the v1.1 look: Caveat for handwriting, DM Sans for UI, soft shadows, no gradients, no glass, no decoration.
  * One exception, asked for by the owner: the full-screen composer sits on a frosted, grainy blur. The paper itself stays matte.
  * Stickers (owner's direction): our own hand-drawn set in renderer/components/Stickers.tsx, ink outlines, flat warm fills, white die-cut edge. Each one is tied to meaning (a note's words or what you picked) or to the moment (the mascot by time of day, a candle after work, 11:11). Never piled in one spot, never cutesy copy. Don't copy other brands' characters.
* Copy and examples are for office colleagues: work examples (reports, rooms, follow-ups), never personal ones.
* Notes never steal focus; overlay is click-through except over a note.
* Never duplicate Daybook's hourly/EOD reminders. Never write into Daybook's data.
* IPC: add handler in main.ts + method in renderer/lib/api.ts (and the mock) together.
* Commits / PRs only when asked.
