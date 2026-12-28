// The normal class times: when each period starts and ends, Monday to Thursday
// and Friday. Kept in public.block_time_defaults as dated sets, so a change
// starts on a chosen date and older dates keep the times they had.
// TOC Day Plans reads these rows to put times on a day plan.
//
// Length is always worked out from start and end. It is never stored, so the
// two can't disagree.

export type DayType = 'mon_thu' | 'fri';

export type Period = { slot: string; start_time: string; end_time: string }; // HH:MM

export type BlockTimeRow = Period & {
  template_key: DayType;
  effective_from: string; // YYYY-MM-DD
  effective_to: string | null; // the first date it no longer applies
};

export type TimesByDay = Record<DayType, Period[]>;

export const DAY_TYPES: DayType[] = ['mon_thu', 'fri'];
export const DAY_LABEL: Record<DayType, string> = { mon_thu: 'Monday to Thursday', fri: 'Friday' };

// The slot names TOC Day Plans pairs with the block rotation, in order.
// These times are only a starting point for a database that has none yet.
export const STARTING_TIMES: TimesByDay = {
  mon_thu: [
    { slot: 'P1', start_time: '08:30', end_time: '09:40' },
    { slot: 'P2', start_time: '09:45', end_time: '10:55' },
    { slot: 'Flex', start_time: '11:00', end_time: '11:50' },
    { slot: 'Lunch', start_time: '11:50', end_time: '12:35' },
    { slot: 'P5', start_time: '12:40', end_time: '13:50' },
    { slot: 'P6', start_time: '13:55', end_time: '15:05' },
  ],
  fri: [
    { slot: 'P1', start_time: '09:10', end_time: '10:10' },
    { slot: 'P2', start_time: '10:15', end_time: '11:15' },
    { slot: 'Chapel', start_time: '11:20', end_time: '12:10' },
    { slot: 'Lunch', start_time: '12:10', end_time: '13:00' },
    { slot: 'P5', start_time: '13:00', end_time: '14:00' },
    { slot: 'P6', start_time: '14:05', end_time: '15:05' },
  ],
};

// A TOC may cover any period: a class, CLE or Flex, chapel or lunch supervision.
// CLE and Flex share one slot, stored as "Flex", and the block rotation says which it is that day.
const OTHER_PERIODS: Record<string, string> = { flex: 'CLE or Flex', chapel: 'Chapel', lunch: 'Lunch supervision' };
const otherPeriod = (slot: string): string | undefined => OTHER_PERIODS[slot.trim().toLowerCase()];

/** What to call a period on screen. The stored name stays as it is, because TOC Day Plans looks for it. */
export const periodName = (slot: string): string => otherPeriod(slot) ?? slot;

function toMinutes(time: string): number | null {
  const m = /^(\d{2}):(\d{2})/.exec(time ?? '');
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Minutes from start to end, or null if a time is missing or the end isn't after the start. */
export function lengthInMinutes(p: Pick<Period, 'start_time' | 'end_time'>): number | null {
  const start = toMinutes(p.start_time);
  const end = toMinutes(p.end_time);
  return start === null || end === null || end <= start ? null : end - start;
}

/** "Class: 70 minutes", "CLE or Flex: 50 minutes" and so on, or "60 to 70 minutes" when the classes differ. */
export function lengthsInWords(periods: Period[]): { name: string; length: string }[] {
  const byName = new Map<string, number[]>();
  for (const p of periods) {
    const minutes = lengthInMinutes(p);
    const name = otherPeriod(p.slot) ?? 'Class';
    if (minutes !== null) byName.set(name, [...(byName.get(name) ?? []), minutes]);
  }
  return [...byName].map(([name, all]) => {
    const [min, max] = [Math.min(...all), Math.max(...all)];
    return { name, length: min === max ? `${min} minutes` : `${min} to ${max} minutes` };
  });
}

/** Today's date where the person is. toISOString() would give tomorrow's in a BC evening. */
export function localIsoDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A real date with a believable year. A date box gives "0002-01-06" while the year is still being typed. */
export const isUsableDate = (s: string) => /^2\d{3}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** The set in use on a date: the newest one that has started and hasn't ended. Same rule as get_block_times_for_date. */
export function setForDate(rows: BlockTimeRow[], day: DayType, date: string): { from: string; periods: Period[] } | null {
  const live = rows.filter(r => r.template_key === day && r.effective_from <= date && (!r.effective_to || r.effective_to > date));
  if (!live.length) return null;
  const from = live.reduce((max, r) => (r.effective_from > max ? r.effective_from : max), '');
  return { from, periods: toPeriods(live.filter(r => r.effective_from === from)) };
}

/** Dates after `date` on which a new set starts, soonest first. */
export function upcomingDates(rows: BlockTimeRow[], date: string): string[] {
  return [...new Set(rows.filter(r => r.effective_from > date).map(r => r.effective_from))].sort();
}

function toPeriods(rows: BlockTimeRow[]): Period[] {
  return rows
    .map(r => ({ slot: r.slot, start_time: r.start_time.slice(0, 5), end_time: r.end_time.slice(0, 5) }))
    .sort((a, b) => a.start_time.localeCompare(b.start_time) || a.end_time.localeCompare(b.end_time));
}

/** What stops these times from being saved, in everyday words. Empty when they're fine. */
export function problemsWith(times: TimesByDay, from: string): string[] {
  const problems: string[] = [];
  if (!isUsableDate(from)) problems.push('Pick the date these times start.');
  for (const day of DAY_TYPES) {
    let before: Period | null = null;
    for (const p of times[day]) {
      if (toMinutes(p.start_time) === null || toMinutes(p.end_time) === null) {
        problems.push(`${DAY_LABEL[day]}, ${periodName(p.slot)}: fill in both times.`);
        continue;
      }
      if (lengthInMinutes(p) === null) problems.push(`${DAY_LABEL[day]}, ${periodName(p.slot)}: the end has to be after the start.`);
      // TOC Day Plans pairs periods with blocks by their order in the day, so the order must hold.
      else if (before && p.start_time < before.end_time) problems.push(`${DAY_LABEL[day]}, ${periodName(p.slot)}: it starts before ${periodName(before.slot)} ends.`);
      before = p;
    }
  }
  return problems;
}

export type SavePlan = {
  /** The new set. A set that already starts on this date is overwritten, period by period. */
  rows: BlockTimeRow[];
  /** Older sets still running on this date end on it. */
  closeBefore: string;
};

/**
 * What to write so the new times apply from `from`. The new set ends where a
 * later set, if there is one, already starts.
 */
export function planSave(existing: BlockTimeRow[], times: TimesByDay, from: string): SavePlan {
  const rows = DAY_TYPES.flatMap(day => {
    const later = existing.filter(r => r.template_key === day && r.effective_from > from).map(r => r.effective_from).sort();
    return times[day].map(p => ({ ...p, template_key: day, effective_from: from, effective_to: later[0] ?? null }));
  });
  return { rows, closeBefore: from };
}

/** Where the set before a removed one should now end: the next set's start, or never. */
export function endAfterRemoving(existing: BlockTimeRow[], from: string): string | null {
  return upcomingDates(existing, from)[0] ?? null;
}
