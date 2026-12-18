# Releasing Stickies

One rule: **CHANGELOG.md is the release notes.** The section for a version is what people read in the app's update card and on the updates screen, and it becomes the GitHub release text and the notes inside `latest.yml`. Nothing else is written by hand.

## 1. Write the notes

Add a section at the top of `CHANGELOG.md`, newest first:

```markdown
## 1.1.0 - 2027-01-20

A calmer morning, and notes that know about month ends.

### Highlights
* **Month-end repeats.** "submit expenses last working day" repeats on the last working day of each month.
* **Remembers your paper.** The composer starts on the paper and colour you used last.
* **Fixed: a double landing.** A snoozed note could land twice after the laptop woke up.

### Writing a note
* **Lead.** One or two plain sentences.

### Fixes
* **Snooze after sleep.** A snoozed note could land twice after the laptop woke up.
```

- **The intro line** is the headline of the update card. One sentence, what this version is about.
- **Highlights**: one to three lines; they are what the card shows. Pick what a colleague would notice.
- **Every line** is `* **Bold lead.** Sentence.` Written for colleagues: what changed for them, not how it was built. No file names, no "refactor", no internal fixes nobody saw.
- **Sections** are optional, grouped by where it happens in the app (On your desktop, Writing a note, The wall, Stays out of the way, Your Mac or PC, Fixes). "Good to know" shows as a quiet box at the end.
- One section per version. Never edit a released version's section except to fix a typo.

`npm test` checks all of this: the top section must match `package.json`'s version, have a date, an intro, one to three highlights, and a bold lead on every line.

## 2. Bump the version

Edit `"version"` in `package.json` (and run `npm install` to update the lockfile). Semantic versions:

- `1.0.1` fixes only
- `1.1.0` anything new
- `2.0.0` something people have to relearn

## 3. Release

```bash
npm run typecheck && npm test
git commit -am "Stickies 1.1.0"
git tag v1.1.0
git push origin main --tags
```

The `v*` tag runs `.github/workflows/release.yml`: it builds Windows and macOS, writes this version's notes with `scripts/release-notes.mjs` (the build stops if they are missing, or if the tag doesn't match `package.json`), and publishes the GitHub release with the installers and `latest.yml` / `latest-mac.yml`.

## What people see

- **On start, every 2 hours, after the laptop wakes and when the window opens,** Stickies checks GitHub for a newer release. A failed check tries again after 1, 3, 10, 30, then 60 minutes.
- **The card shows in the window,** or as a note on the desktop when the window is closed or not in front (never in quiet hours, Focus or while presenting). It waits for something to do: on Windows that's when the download is ready.
- **After an update,** the first start shows that version's highlights once.
- **Windows** downloads it quietly; the update card says when it's ready, and **restart now** installs it and reopens Stickies on the new version.
- **Mac** builds are unsigned, so the card offers the `.dmg` for the Mac's chip, then the steps to replace the app and the Terminal line (`xattr -cr …`) for when macOS won't open it.
- **"tomorrow"** keeps the card away until 8 the next morning (a still newer version shows anyway); the tray menu and the dot on the sidebar's updates button still show it.

## Try the update flow without a release

```bash
STICKIES_UPDATE_PREVIEW=win npm run dev   # downloading → ready → restart now
STICKIES_UPDATE_PREVIEW=mac npm run dev   # download → finish installing
```

The app pretends the next minor version is out, with sample notes. Nothing is downloaded or installed.

To run the real check in a dev build, serve a folder with a `latest-mac.yml` / `latest.yml` and start with `STICKIES_UPDATE_FEED=http://127.0.0.1:8099`. The installed app ignores this.
