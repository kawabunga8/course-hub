'use client';

import { useEffect, useMemo, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import {
  DAY_LABEL, DAY_TYPES, STARTING_TIMES, classLengthWords, isClassPeriod, lengthInMinutes, localIsoDate,
  planSave, problemsWith, setForDate, upcomingDates,
  type BlockTimeRow, type DayType, type TimesByDay,
} from '@/lib/block-times';

const RCS = {
  deepNavy: '#1F4E79', midBlue: '#2E75B6', lightBlue: '#D6E4F0',
  gold: '#C9A84C', paleGold: '#FDF3DC', white: '#FFFFFF', textDark: '#1A1A1A',
} as const;

const label = { fontSize: 12, color: RCS.midBlue } as const;
const input = { padding: 6, border: `1px solid ${RCS.deepNavy}`, borderRadius: 6 } as const;
const cell = { padding: '6px 8px', textAlign: 'left' } as const;
const plainBtn = {
  background: RCS.white, color: RCS.deepNavy, border: `1px solid ${RCS.deepNavy}`,
  borderRadius: 10, fontWeight: 800, padding: '6px 12px', cursor: 'pointer',
} as const;

const niceDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });

// The times in use on a date, or the starting times where nothing is saved.
function timesOn(rows: BlockTimeRow[], date: string): TimesByDay {
  return {
    mon_thu: setForDate(rows, 'mon_thu', date)?.periods ?? STARTING_TIMES.mon_thu,
    fri: setForDate(rows, 'fri', date)?.periods ?? STARTING_TIMES.fri,
  };
}

function errorWords(e: { code?: string; message?: string }): string {
  if (e.code === '42501' || /row-level security|permission denied/i.test(e.message ?? '')) {
    return "This account can look at the class times but can't change them. Sign in with a staff account that can edit.";
  }
  if (e.code === '42P01' || e.code === 'PGRST205') return "The database has no table for class times yet (block_time_defaults).";
  return e.message || 'Something went wrong.';
}

export default function ClassLengthBox() {
  const [rows, setRows] = useState<BlockTimeRow[]>([]);
  const [times, setTimes] = useState<TimesByDay>(STARTING_TIMES);
  const [from, setFrom] = useState(() => localIsoDate());
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'failed'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function load(show: string) {
    const { data, error } = await getSupabaseClient()
      .from('block_time_defaults')
      .select('template_key,slot,start_time,end_time,effective_from,effective_to')
      .order('effective_from');
    // Without the saved times, the boxes would show made-up ones that look real.
    if (error) { setError(errorWords(error)); setStatus('failed'); return; }
    const found = (data ?? []) as BlockTimeRow[];
    setRows(found);
    setTimes(timesOn(found, show));
    setFrom(show);
    setStatus('ready');
  }

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(localIsoDate()); }, []);

  const today = localIsoDate();
  const upcoming = upcomingDates(rows, today);
  const nothingSaved = !setForDate(rows, 'mon_thu', today) && !setForDate(rows, 'fri', today);
  const problems = useMemo(() => problemsWith(times, from), [times, from]);

  function change(day: DayType, i: number, patch: { start_time?: string; end_time?: string }) {
    setSaved(null);
    setTimes(prev => ({ ...prev, [day]: prev[day].map((p, n) => (n === i ? { ...p, ...patch } : p)) }));
  }

  function show(date: string) {
    setSaved(null);
    setError(null);
    setTimes(timesOn(rows, date));
    setFrom(date);
  }

  async function save() {
    setStatus('saving');
    setError(null);
    setSaved(null);
    const supabase = getSupabaseClient();
    const plan = planSave(rows, times, from);

    // The new times go in first. If the second step fails, the newest set still
    // wins, so no date is ever left without times.
    const { error: insertError } = await supabase
      .from('block_time_defaults')
      .upsert(plan.rows, { onConflict: 'template_key,effective_from,slot' });
    if (insertError) { setError(errorWords(insertError)); setStatus('ready'); return; }

    const { error: closeError } = await supabase
      .from('block_time_defaults')
      .update({ effective_to: plan.closeBefore })
      .lt('effective_from', plan.closeBefore)
      .or(`effective_to.is.null,effective_to.gt.${plan.closeBefore}`);

    await load(from);
    if (closeError) setError(`The new times are saved, but the old ones couldn't be marked as ended: ${errorWords(closeError)}`);
    const until = plan.rows[0]?.effective_to;
    setSaved(
      from > today ? `Saved. These times start on ${niceDate(from)}.`
        : until && until <= today ? `Saved for days from ${niceDate(from)} until ${niceDate(until)}. Today’s times didn’t change.`
          : 'Saved. Day plans use these times now.'
    );
  }

  const busy = status === 'loading' || status === 'saving';

  return (
    <section style={{ marginTop: 32 }}>
      <h2 style={{ color: RCS.deepNavy, marginBottom: 6 }}>Class length</h2>
      <p style={{ fontSize: 13, color: '#555', margin: '0 0 16px', maxWidth: 640 }}>
        Set when each period starts and ends on a normal day. The length is worked out for you.
        TOC-Dayplans uses these times on every day plan.
      </p>

      {status === 'loading' && <div>Loading…</div>}
      {error && <div role="alert" style={{ color: 'crimson', marginBottom: 12 }}>{error}</div>}
      {status === 'failed' && (
        <button type="button" onClick={() => { setError(null); setStatus('loading'); void load(today); }} style={plainBtn}>Try again</button>
      )}

      {(status === 'ready' || status === 'saving') && (
        <div style={{ border: `1px solid ${RCS.deepNavy}`, borderRadius: 12, padding: 16, background: RCS.paleGold, display: 'grid', gap: 16, maxWidth: 860 }}>
          {nothingSaved && (
            <div style={{ color: '#7F1D1D' }}>No class times are saved yet. These are a starting point, so check each one before you save.</div>
          )}
          {upcoming.map(date => (
            <div key={date} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span>New times are saved to start on <b>{niceDate(date)}</b>.</span>
              {from === date
                ? <button type="button" disabled={busy} onClick={() => show(today)} style={plainBtn}>Show today’s times</button>
                : <button type="button" disabled={busy} onClick={() => show(date)} style={plainBtn}>Show those times</button>}
            </div>
          ))}

          <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
            {DAY_TYPES.map(day => (
              <div key={day}>
                <div style={{ fontWeight: 900, color: RCS.deepNavy }}>{DAY_LABEL[day]}</div>
                <div style={{ fontSize: 13, marginBottom: 6 }}>
                  {classLengthWords(times[day]) ? <>A class is <b>{classLengthWords(times[day])}</b></> : 'Fill in the times to see the length'}
                </div>
                <table style={{ borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>{['Period', 'Start', 'End', 'Length'].map(h => <th key={h} scope="col" style={{ ...cell, ...label }}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {times[day].map((p, i) => {
                      const minutes = lengthInMinutes(p);
                      return (
                        <tr key={p.slot}>
                          <th scope="row" style={{ ...cell, fontWeight: isClassPeriod(p.slot) ? 900 : 500, color: RCS.midBlue }}>{p.slot}</th>
                          <td style={cell}>
                            <input type="time" aria-label={`${DAY_LABEL[day]}, ${p.slot} start`} value={p.start_time} disabled={busy}
                              onChange={e => change(day, i, { start_time: e.target.value })} style={input} />
                          </td>
                          <td style={cell}>
                            <input type="time" aria-label={`${DAY_LABEL[day]}, ${p.slot} end`} value={p.end_time} disabled={busy}
                              onChange={e => change(day, i, { end_time: e.target.value })} style={input} />
                          </td>
                          <td style={{ ...cell, whiteSpace: 'nowrap' }}>{minutes === null ? '—' : `${minutes} min`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          <label style={{ display: 'grid', gap: 4, justifySelf: 'start' }}>
            <span style={label}>These times start on</span>
            <input type="date" value={from} disabled={busy} onChange={e => { setSaved(null); setFrom(e.target.value); }} style={input} />
            <span style={{ fontSize: 12, color: '#555' }}>Days before this date keep the times they had.</span>
          </label>

          {problems.length > 0 && (
            <ul role="alert" style={{ margin: 0, paddingLeft: 18, color: '#7F1D1D' }}>{problems.map(p => <li key={p}>{p}</li>)}</ul>
          )}

          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button" onClick={save} disabled={busy || problems.length > 0}
              style={{ background: RCS.deepNavy, color: RCS.white, border: `1px solid ${RCS.gold}`, borderRadius: 10, fontWeight: 900,
                       padding: '8px 16px', cursor: 'pointer', opacity: busy || problems.length ? 0.6 : 1 }}>
              {status === 'saving' ? 'Saving…' : 'Save class times'}
            </button>
            <span role="status" style={{ color: '#166534', fontWeight: 700 }}>{saved}</span>
          </div>
        </div>
      )}
    </section>
  );
}
