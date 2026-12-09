# Stickies

Paper reminders that land on your desktop. Made for the office team that uses Daybook.

## Install (pilot)

* **Windows:** run `Stickies-Setup-x.y.z.exe`. If SmartScreen appears: **More info → Run anyway**. No admin needed.
* **Mac (Apple silicon):** open the `.dmg` and drag Stickies to Applications. The first time, macOS says it can't verify the developer: click **Done**, then open **System Settings → Privacy & Security**, scroll down and click **Open Anyway** (on older macOS, right-click Stickies → **Open** also works). Only needed once.

Stickies starts with your computer and lives in the tray / menu bar. Press **Ctrl+Shift+Space** (⌘⇧Space on Mac) anywhere to write a note.

## Data

Everything stays on your computer, in the app data folder (`%APPDATA%\stickies\data` on Windows, `~/Library/Application Support/stickies/data` on Mac). Uninstalling keeps it.

## Releasing

Same as Daybook: bump `version` in `package.json`, add a `CHANGELOG.md` section, then tag `vX.Y.Z` and push the tag. GitHub Actions builds Windows + Mac and publishes the release; installed apps update themselves (Windows) or offer the download (Mac).
