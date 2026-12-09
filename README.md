# Stickies

Paper reminders that land on your desktop. Made for the office team that uses Daybook.

## Install (pilot)

* **Windows:** run `Stickies-Setup-x.y.z.exe`. If SmartScreen appears: **More info → Run anyway**. No admin needed.
* **Mac:** open the `.dmg`, drag Stickies to Applications, then right-click → **Open** the first time.

Stickies starts with your computer and lives in the tray / menu bar. Press **Ctrl+Shift+Space** (⌘⇧Space on Mac) anywhere to write a note.

## Data

Everything stays on your computer, in the app data folder (`%APPDATA%\stickies\data` on Windows, `~/Library/Application Support/stickies/data` on Mac). Uninstalling keeps it.

## Releasing

Same as Daybook: bump `version` in `package.json`, add a `CHANGELOG.md` section, then tag `vX.Y.Z` and push the tag. GitHub Actions builds Windows + Mac and publishes the release; installed apps update themselves (Windows) or offer the download (Mac).
