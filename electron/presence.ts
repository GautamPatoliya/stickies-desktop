import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PresenceSignals } from '../shared/hold';

const POLL_MS = 8_000;

/*
 * Signals that should keep notes off the screen. Every check is best effort and
 * needs no extra OS permission; anything that fails counts as "not presenting".
 * The tray's pause is the manual fallback for shares we cannot see (e.g. Meet in a browser).
 */

// macOS: is the frontmost app showing a window the size of a whole display (native full screen, Keynote, video)?
const MAC_FULLSCREEN_JXA = `
ObjC.import('CoreGraphics'); ObjC.import('AppKit');
const front = $.NSWorkspace.sharedWorkspace.frontmostApplication;
const pid = front.isNil() ? -1 : front.processIdentifier;
const screens = ObjC.unwrap($.NSScreen.screens).map(s => [s.frame.size.width, s.frame.size.height]);
const wins = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, 0))) || [];
String(wins.some(w => w.kCGWindowLayer === 0 && w.kCGWindowOwnerPID === pid && w.kCGWindowOwnerPID !== ${process.pid}
  && screens.some(([sw, sh]) => Math.abs(w.kCGWindowBounds.Width - sw) < 2 && Math.abs(w.kCGWindowBounds.Height - sh) < 2)));
`;

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 4_000, windowsHide: true }, (err, out) => resolve(err ? '' : String(out).trim()));
  });
}

function macFocusOn(): boolean {
  try {
    const file = path.join(os.homedir(), 'Library/DoNotDisturb/DB/Assertions.json');
    const j = JSON.parse(fs.readFileSync(file, 'utf8')) as { data?: { storeAssertionRecords?: unknown[] }[] };
    return (j.data ?? []).some((d) => (d.storeAssertionRecords?.length ?? 0) > 0);
  } catch {
    return false;
  }
}

async function macSignals(): Promise<PresenceSignals> {
  const [full, zoomShare] = await Promise.all([
    run('osascript', ['-l', 'JavaScript', '-e', MAC_FULLSCREEN_JXA]),
    run('pgrep', ['-x', 'CptHost']), // Zoom's screen-share helper
  ]);
  return { presenting: full === 'true' || zoomShare !== '', focus: macFocusOn() };
}

// Windows: SHQueryUserNotificationState is the OS's own "don't show notifications now" answer
// (2 busy/full screen, 3 full-screen game/video, 4 presentation mode). One long-lived hidden PowerShell.
const WIN_SCRIPT = `
Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class Q{[DllImport("shell32.dll")]public static extern int SHQueryUserNotificationState(out int s);}'
while ($true) {
  $s = 0; [void][Q]::SHQueryUserNotificationState([ref]$s)
  $z = @(Get-Process CptHost -ErrorAction SilentlyContinue).Count
  [Console]::Out.WriteLine("$s $z"); [Console]::Out.Flush()
  Start-Sleep -Milliseconds ${POLL_MS}
}`;

export function watchPresence(onChange: (s: PresenceSignals) => void): () => void {
  let last = '';
  const emit = (s: PresenceSignals) => {
    const key = `${s.presenting}|${s.focus}`;
    if (key === last) return;
    last = key;
    onChange(s);
  };

  if (process.platform === 'darwin') {
    let busy = false;
    const poll = async () => {
      if (busy) return;
      busy = true;
      try {
        emit(await macSignals());
      } finally {
        busy = false;
      }
    };
    void poll();
    const t = setInterval(() => void poll(), POLL_MS);
    return () => clearInterval(t);
  }

  if (process.platform === 'win32') {
    let child: ChildProcess | null = null;
    let stopped = false;
    const start = () => {
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WIN_SCRIPT], {
        windowsHide: true,
      });
      let buf = '';
      child.stdout?.on('data', (d) => {
        buf += String(d);
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        const line = lines.filter(Boolean).pop();
        if (!line) return;
        const [state, zoom] = line.split(' ').map(Number);
        emit({ presenting: state === 2 || state === 3 || state === 4 || zoom > 0, focus: false });
      });
      child.on('exit', () => {
        if (!stopped) setTimeout(start, 30_000); // try again later; never spin
      });
    };
    start();
    return () => {
      stopped = true;
      child?.kill();
    };
  }

  return () => undefined;
}
