'use client';

import { useEffect, useMemo, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import {
  DAY_LABEL, DAY_TYPES, STARTING_TIMES, endAfterRemoving, isUsableDate, lengthInMinutes,
  lengthsInWords, localIsoDate, periodName, planSave, problemsWith, setForDate, upcomingDates,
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
  if (e.code === '42P01' || e.code === 'PGRST205') return 'The database has no table for class times yet (block_time_defaults).';
  if (/failed to fetch|load failed|networkerror/i.test(e.message ?? '')) return "Course Hub couldn't reach the database. Check that it's running, then try again.";
  return e.message || 'Something went wrong. Try again.';
}

const readRows = () => getSupabaseClient()
  .from('block_time_defaults')
  .select('template_key,slot,start_time,end_time,effective_from,effective_to')
  .order('effective_from');

export default function ClassLengthBox() {
  const [rows, setRows] = useState<BlockTimeRow[]>([]);
  const [times, setTimes] = useState<TimesByDay>(STARTING_TIMES);
  const [from, setFrom] = useState(() => localIsoDate());
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'failed'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [edited, setEdited] = useState(false);
  // The date whose saved times the boxes were filled from.
  const [shownFor, setShownFor] = useState(from);

  function fill(found: BlockTimeRow[], date: string) {
    setRows(found);
    setTimes(timesOn(found, date));
    setFrom(date);
    setShownFor(date);
    setEdited(false);
  }

  async function load(date: string): Promise<boolean> {
    const { data, error } = await readRows();
    // Without the saved times, the boxes would show made-up ones that look real.
    if (error) { setError(errorWords(error)); setStatus('failed'); return false; }
    fill((data ?? []) as BlockTimeRow[], date);
    setStatus('ready');
    return true;
  }

  // Once, when the page opens.
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { void load(localIsoDate()); }, []);

  const today = localIsoDate();
  const upcoming = upcomingDates(rows, today);
  const missing = DAY_TYPES.filter(day => !setForDate(rows, day, isUsableDate(from) ? from : today));
  const problems = useMemo(() => problemsWith(times, from), [times, from]);
  const startOf = (date: string) => DAY_TYPES.map(day => setForDate(rows, day, date)?.from ?? '').join();
  // Edits were typed over one set, and the chosen date now falls in another one.
  const replacesOther = isUsableDate(from) && startOf(from) !== startOf(shownFor);

  function change(day: DayType, i: number, patch: { start_time?: string; end_time?: string }) {
    setSaved(null);
    setEdited(true);
    setTimes(prev => ({ ...prev, [day]: prev[day].map((p, n) => (n === i ? { ...p, ...patch } : p)) }));
  }

  function show(date: string) {
    setSaved(null);
    setError(null);
    fill(rows, date);
  }

  // Picking a date shows that date's times, so saving can't quietly undo a set
  // that was already saved for it. Times typed by hand are kept, with a warning.
  function pickDate(date: string) {
    setSaved(null);
    if (!edited && isUsableDate(date)) fill(rows, date);
    else setFrom(date);
  }

  async function save() {
    setStatus('saving');
    setError(null);
    setSaved(null);
    const supabase = getSupabaseClient();

    // Read again first: another tab may have added a set since this page opened.
    const { data: fresh, error: readError } = await readRows();
    if (readError) { setError(`Nothing was saved. ${errorWords(readError)}`); setStatus('ready'); return; }
    const plan = planSave((fresh ?? []) as BlockTimeRow[], times, from);

    // The new times go in before the old ones end, so no date is ever left without times.
    const { error: insertError } = await supabase
      .from('block_time_defaults')
      .upsert(plan.rows, { onConflict: 'template_key,effective_from,slot' });
    if (insertError) { setError(`Nothing was saved. ${errorWords(insertError)}`); setStatus('ready'); return; }

    const { error: closeError } = await supabase
      .from('block_time_defaults')
      .update({ effective_to: plan.closeBefore })
      .lt('effective_from', plan.closeBefore)
      .or(`effective_to.is.null,effective_to.gt.${plan.closeBefore}`);

    const reloaded = await load(from);
    if (closeError) {
      setError('Your new times are in, but the last step didn’t finish, so some day plans may still get the old ones. Press Save class times again.');
      return;
    }
    if (!reloaded) { setError('Your times are saved, but the page couldn’t show them again. Press Try again.'); return; }
    const until = plan.rows[0]?.effective_to;
    setSaved(
      from > today ? `Saved. These times start on ${niceDate(from)}.`
        : until && until <= today ? `Saved for days from ${niceDate(from)} until ${niceDate(until)}. Today’s times didn’t change.`
          : 'Saved. These are the normal times now.'
    );
  }

  async function remove(date: string) {
    if (!window.confirm(`Remove the times that start on ${niceDate(date)}? The times before them will carry on instead.`)) return;
    setStatus('saving');
    setError(null);
    setSaved(null);
    const supabase = getSupabaseClient();
    const { data: fresh, error: readError } = await readRows();
    if (readError) { setError(`Nothing was removed. ${errorWords(readError)}`); setStatus('ready'); return; }

    // The earlier times carry on first, so no date is ever left without times.
    const { error: extendError } = await supabase
      .from('block_time_defaults')
      .update({ effective_to: endAfterRemoving((fresh ?? []) as BlockTimeRow[], date) })
      .eq('effective_to', date);
    if (extendError) { setError(`Nothing was removed. ${errorWords(extendError)}`); setStatus('ready'); return; }
    const { error: deleteError } = await supabase.from('block_time_defaults').delete().eq('effective_from', date);

    const reloaded = await load(today);
    if (deleteError) setError('That didn’t finish, so those times are still there. Press Remove again.');
    else if (!reloaded) setError('Those times are removed, but the page couldn’t show the rest. Press Try again.');
    else setSaved('Removed.');
  }

  const busy = status === 'loading' || status === 'saving';

  return (
    <section style={{ marginTop: 32 }}>
      <h2 style={{ color: RCS.deepNavy, marginBottom: 6 }}>Class length</h2>
      <p style={{ fontSize: 13, color: '#555', margin: '0 0 16px', maxWidth: 640 }}>
        Set when each class, CLE or Flex, chapel and lunch starts and ends on a normal day. The length is
        worked out for you. A TOC may cover any of them.
        TOC-Dayplans uses these as the normal times.
      </p>

      {status === 'loading' && <div>Loading…</div>}
      {error && <div role="alert" style={{ color: 'crimson', marginBottom: 12 }}>{error}</div>}
      {status === 'failed' && (
        <button type="button" onClick={() => { setError(null); setStatus('loading'); void load(today); }} style={plainBtn}>Try again</button>
      )}

      {(status === 'ready' || status === 'saving') && (
        <div style={{ border: `1px solid ${RCS.deepNavy}`, borderRadius: 12, padding: 16, background: RCS.paleGold, display: 'grid', gap: 16, maxWidth: 860 }}>
          {missing.length > 0 && (
            <div style={{ color: '#7F1D1D' }}>
              Course Hub found no saved times for {missing.map(day => DAY_LABEL[day]).join(' or ')} on this date.
              The ones shown are a starting point, so check each one before you save.
            </div>
          )}
          {upcoming.map(date => (
            <div key={date} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span>New times are saved to start on <b>{niceDate(date)}</b>.</span>
              {from !== date && <button type="button" disabled={busy} onClick={() => show(date)} style={plainBtn}>Show those times</button>}
              <button type="button" disabled={busy} onClick={() => void remove(date)} style={plainBtn}>Remove</button>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
            {DAY_TYPES.map(day => (
              <div key={day}>
                <div style={{ fontWeight: 900, color: RCS.deepNavy }}>{DAY_LABEL[day]}</div>
                <div style={{ fontSize: 13, marginBottom: 6 }}>
                  {lengthsInWords(times[day]).map(({ name, length }) => <div key={name}>{name}: <b>{length}</b></div>)}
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
                          <th scope="row" style={{ ...cell, fontWeight: 900, color: RCS.midBlue }}>{periodName(p.slot)}</th>
                          <td style={cell}>
                            <input type="time" aria-label={`${DAY_LABEL[day]}, ${periodName(p.slot)} start`} value={p.start_time} disabled={busy}
                              onChange={e => change(day, i, { start_time: e.target.value })} style={input} />
                          </td>
                          <td style={cell}>
                            <input type="time" aria-label={`${DAY_LABEL[day]}, ${periodName(p.slot)} end`} value={p.end_time} disabled={busy}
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
            <input type="date" value={from} disabled={busy} onChange={e => pickDate(e.target.value)} style={input} />
            <span style={{ fontSize: 12, color: '#555' }}>Days before this date keep the times they had.</span>
          </label>

          {replacesOther && (
            <div role="alert" style={{ color: '#7F1D1D' }}>
              Other times are already saved for {niceDate(from)}. Saving puts the times above in their place.{' '}
              <button type="button" disabled={busy} onClick={() => show(from)} style={plainBtn}>Show the saved ones instead</button>
            </div>
          )}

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
            {(edited || from !== today) && (
              <button type="button" disabled={busy} onClick={() => show(today)} style={plainBtn}>
                {edited ? 'Undo my changes' : 'Show today’s times'}
              </button>
            )}
            <span role="status" style={{ color: '#166534', fontWeight: 700 }}>{saved}</span>
          </div>
        </div>
      )}
    </section>
  );
}
