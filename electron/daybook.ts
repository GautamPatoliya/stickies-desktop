import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { DaybookProfile } from '../shared/types';

/**
 * Read-only peek at Daybook's settings so onboarding can prefill name and hours.
 * Never writes to Daybook's folder. Folder name has been "daybook" and, historically,
 * "work-task-tracker".
 */
export function readDaybookProfile(): DaybookProfile | null {
  const appData = app.getPath('appData');
  for (const folder of ['daybook', 'Daybook', 'work-task-tracker']) {
    const file = path.join(appData, folder, 'settings.json');
    try {
      if (!fs.existsSync(file)) continue;
      const s = JSON.parse(fs.readFileSync(file, 'utf8')) as {
        authorName?: string;
        workingDays?: number[];
        popupHours?: { hourlyStart?: number; hourlyEnd?: number };
        eodHour?: number;
        eodMinute?: number;
      };
      const start = typeof s.popupHours?.hourlyStart === 'number' ? s.popupHours.hourlyStart : 10;
      const endH = typeof s.eodHour === 'number' ? s.eodHour : (s.popupHours?.hourlyEnd ?? 19);
      const endM = typeof s.eodMinute === 'number' ? s.eodMinute : 0;
      return {
        name: (s.authorName ?? '').trim(),
        workingDays: Array.isArray(s.workingDays) && s.workingDays.length ? s.workingDays : [1, 2, 3, 4, 5],
        workStartMin: Math.round(start * 60),
        workEndMin: endH * 60 + endM,
      };
    } catch {
      continue;
    }
  }
  return null;
}
