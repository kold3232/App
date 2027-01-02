import { useEffect, useState } from 'react';

/**
 * A business's week, Monday first. A day is null when closed, or when it opens
 * and closes in minutes from midnight. [0, 1440] is open all day.
 */
export type OpeningHours = ([number, number] | null)[];

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const ALL_DAY = 1440;

/** 540 -> "9:00". The end of the day reads better as a word than as 24:00. */
export function clock(minute: number): string {
  if (minute === ALL_DAY) return 'midnight';
  return `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`;
}

export function describeDay(day: [number, number] | null): string {
  if (!day) return 'Closed';
  return day[0] === 0 && day[1] === ALL_DAY ? '24 hours' : `${clock(day[0])} to ${clock(day[1])}`;
}

/** One o'clock in the morning, UTC, on the last Sunday of a month. */
function lastSunday(year: number, month: number): number {
  const end = new Date(Date.UTC(year, month + 1, 0, 1));
  return end.getTime() - end.getUTCDay() * 24 * 60 * 60 * 1000;
}

/**
 * The day (0 = Monday) and minute it is in Gibraltar, wherever the phone is.
 * Gibraltar is an hour ahead of UTC, two between the last Sundays of March and
 * October. Worked out here because time zones are patchy on older phones.
 */
export function gibraltarNow(now = Date.now()): { day: number; minute: number } {
  const year = new Date(now).getUTCFullYear();
  const summer = now >= lastSunday(year, 2) && now < lastSunday(year, 9);
  const local = new Date(now + (summer ? 2 : 1) * 60 * 60 * 1000);
  return { day: (local.getUTCDay() + 6) % 7, minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** `next` is when it opens again, e.g. "tomorrow at 9:00". Absent if it never does. */
export type OpenState = { open: boolean; label: string; next?: string };

/** Null when the business has not set its hours: say nothing rather than guess. */
export function openState(hours: OpeningHours | undefined, now = Date.now()): OpenState | null {
  if (!hours || hours.length !== 7) return null;
  const { day, minute } = gibraltarNow(now);
  const today = hours[day];
  if (today && minute >= today[0] && minute < today[1]) {
    if (hours.every((d) => d && d[0] === 0 && d[1] === ALL_DAY)) return { open: true, label: 'Open 24 hours' };
    // Open past midnight into tomorrow, so midnight is not when it closes.
    if (today[1] === ALL_DAY && hours[(day + 1) % 7]?.[0] === 0) return { open: true, label: 'Open now' };
    return { open: true, label: `Open until ${clock(today[1])}` };
  }
  for (let ahead = 0; ahead <= 7; ahead++) {
    const next = hours[(day + ahead) % 7];
    if (!next || (ahead === 0 && minute >= next[0])) continue;
    const name = DAY_NAMES[(day + ahead) % 7];
    const when = ahead === 0 ? 'today' : ahead === 1 ? 'tomorrow' : ahead === 7 ? `next ${name}` : name;
    return {
      open: false,
      label: `Closed · opens ${when} ${clock(next[0])}`,
      next: `${ahead > 1 && ahead < 7 ? 'on ' : ''}${when} at ${clock(next[0])}`,
    };
  }
  return { open: false, label: 'Closed for now' };
}

/** openState that changes by itself while the screen is open. */
export function useOpenState(hours: OpeningHours | undefined): OpenState | null {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!hours) return;
    const timer = setInterval(() => tick((n) => n + 1), 60 * 1000);
    return () => clearInterval(timer);
  }, [hours]);
  return openState(hours);
}
