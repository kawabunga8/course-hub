'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import {
  NO_HELPERS, canBeTa, changedPart, problemsWith, sameHelpers, studentLabels, toForm,
  type HelperRow, type Helpers, type StudentName,
} from '@/lib/class-helpers';

const RCS = {
  deepNavy: '#1F4E79', midBlue: '#2E75B6', lightBlue: '#D6E4F0',
  gold: '#C9A84C', paleGold: '#FDF3DC', white: '#FFFFFF', textDark: '#1A1A1A',
} as const;

type Group = { id: string; name: string; block: string | null };
type Student = StudentName & { student_number: string | null; graduated_year: string | null };

const label = { display: 'grid', gap: 4, fontSize: 12, color: RCS.midBlue, minWidth: 0 } as const;
const input = { padding: 6, border: `1px solid ${RCS.deepNavy}`, borderRadius: 6, width: '100%', boxSizing: 'border-box', fontSize: 14 } as const;
const hint = { fontSize: 12, color: '#555' } as const;
const plainBtn = {
  background: RCS.white, color: RCS.deepNavy, border: `1px solid ${RCS.deepNavy}`,
  borderRadius: 10, fontWeight: 800, padding: '6px 12px', cursor: 'pointer',
} as const;

function errorWords(e: { code?: string; message?: string }): string {
  if (e.code === '42501' || /row-level security|permission denied/i.test(e.message ?? '')) {
    return "This account can't change TAs and EAs. Sign in with a staff account that can edit.";
  }
  if (e.code === '42P01' || e.code === 'PGRST205') return 'The database has no table for TAs and EAs yet (class_helpers).';
  if (e.code === '23503') return 'That student or class was just deleted. Reload the page.';
  if (/failed to fetch|load failed|networkerror/i.test(e.message ?? '')) return "Course Hub couldn't reach the database. Check that it's running, then try again.";
  return e.message || 'Something went wrong. Try again.';
}

// The database gives at most 1000 rows at a time.
async function readStudents() {
  const all: Student[] = [];
  for (;;) {
    const { data, error } = await getSupabaseClient().from('students').select('id,first_name,last_name,student_number,graduated_year')
      .order('last_name').order('first_name').order('id').range(all.length, all.length + 999);
    if (error) return { data: null, error };
    all.push(...(data as Student[]));
    if (data.length < 1000) return { data: all, error: null };
  }
}

/** Each class's TA and EA for one school year. Give it the year as its key, so a new year starts fresh. */
export default function HelpersBox({ schoolYear, onUnsaved }: { schoolYear: string; onUnsaved: (unsaved: boolean) => void }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [saved, setSaved] = useState<Map<string, Helpers>>(new Map());

  const [unsavedIds, setUnsavedIds] = useState<ReadonlySet<string>>(new Set());
  const markUnsaved = useCallback((id: string, unsaved: boolean) => setUnsavedIds((prev) => {
    if (prev.has(id) === unsaved) return prev;
    const next = new Set(prev);
    if (unsaved) next.add(id); else next.delete(id);
    return next;
  }), []);
  const unsaved = unsavedIds.size > 0;

  // Leaving the page asks first, and so does changing the year (CoursesClient).
  useEffect(() => {
    onUnsaved(unsaved);
    if (!unsaved) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => { window.removeEventListener('beforeunload', ask); onUnsaved(false); };
  }, [unsaved, onUnsaved]);

  const load = useCallback(async () => {
    const sb = getSupabaseClient();
    const [g, s] = await Promise.all([
      sb.from('teaching_groups').select('id,name,block').eq('school_year', schoolYear).order('block').order('name'),
      readStudents(),
    ]);
    const found = (g.data ?? []) as Group[];
    const h = g.error || s.error ? null : await sb.from('class_helpers')
      .select('teaching_group_id,ta_student_id,ta_job,ea_name,ea_job').in('teaching_group_id', found.map((x) => x.id));
    const failed = g.error ?? s.error ?? h?.error;
    // Empty boxes would look as if nobody had been set.
    if (failed) { setError(errorWords(failed)); setStatus('failed'); return; }
    setGroups(found);
    const rows = (h?.data ?? []) as HelperRow[];
    const tas = new Set(rows.flatMap((r) => r.ta_student_id ?? []));
    setStudents((s.data ?? []).filter((x) => canBeTa(x, schoolYear, tas)));
    setSaved(new Map(rows.map((r) => [r.teaching_group_id, toForm(r)])));
    setStatus('ready');
  }, [schoolYear]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const labels = useMemo(() => studentLabels(students), [students]);

  return (
    <section style={{ marginBottom: 28 }}>
      <h2 style={{ color: RCS.deepNavy, margin: '0 0 6px' }}>TA and EA</h2>
      <p style={{ fontSize: 13, color: '#555', margin: '0 0 12px', maxWidth: 720 }}>
        Who helps in each class in {schoolYear}. A TA is a student. An EA is an educational assistant.
        TOC Day Plans will show these on day plans.
      </p>
      {status === 'loading' && <div>Loading…</div>}
      {status === 'failed' && (
        <div role="alert" style={{ color: 'crimson' }}>
          {error}{' '}
          <button type="button" style={plainBtn} onClick={() => { setStatus('loading'); void load(); }}>Try again</button>
        </div>
      )}
      {status === 'ready' && !groups.length && <div>No classes are set up for {schoolYear}.</div>}
      {status === 'ready' && groups.map((g) => (
        <ClassLine key={g.id} group={g} students={students} labels={labels} saved={saved.get(g.id) ?? NO_HELPERS} onUnsaved={markUnsaved}
          onSaved={(h) => setSaved((prev) => new Map(prev).set(g.id, h))} />
      ))}
    </section>
  );
}

function ClassLine({ group, students, labels, saved, onSaved, onUnsaved }: {
  group: Group; students: Student[]; labels: Map<string, string>; saved: Helpers; onSaved: (h: Helpers) => void;
  onUnsaved: (id: string, unsaved: boolean) => void;
}) {
  const [form, setForm] = useState<Helpers>(saved);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);

  const title = `${group.block ? `${group.block === 'CLE' ? '' : 'Block '}${group.block}: ` : ''}${group.name}`;
  const changed = !sameHelpers(form, saved);
  const problems = problemsWith(form, students);
  useEffect(() => { onUnsaved(group.id, changed); }, [group.id, changed, onUnsaved]);
  const busy = status === 'saving';
  const change = (patch: Partial<Helpers>) => { setForm((f) => ({ ...f, ...patch })); setStatus('idle'); setError(null); };

  async function save() {
    setStatus('saving');
    setError(null);
    const { data, error: saveError } = await getSupabaseClient()
      .from('class_helpers')
      .upsert({ ...changedPart(group.id, form, saved), updated_at: new Date().toISOString() }, { onConflict: 'teaching_group_id' })
      .select('teaching_group_id,ta_student_id,ta_job,ea_name,ea_job')
      .single();
    if (saveError || !data) { setError(`Nothing was saved. ${errorWords(saveError ?? {})}`); setStatus('idle'); return; }
    const now = toForm(data as HelperRow);
    onSaved(now);
    setForm(now);
    setStatus('saved');
  }

  return (
    <div role="group" aria-label={title} style={{ border: `1px solid ${RCS.deepNavy}`, borderRadius: 8, padding: 12, marginBottom: 10, background: RCS.white }}>
      <div style={{ fontWeight: 900, color: RCS.deepNavy, marginBottom: 8 }}>{title}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
        <div style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
          <label style={label}>
            TA (a student)
            <select value={form.ta_student_id} disabled={busy} onChange={(e) => change({ ta_student_id: e.target.value })} style={input}>
              <option value="">No TA</option>
              {students.map((s) => <option key={s.id} value={s.id}>{labels.get(s.id)}</option>)}
            </select>
          </label>
          <label style={label}>
            TA’s job
            <input value={form.ta_job} disabled={busy} onChange={(e) => change({ ta_job: e.target.value })} style={input} />
          </label>
          <div style={hint}>A TOC sees this job, not the student’s name.</div>
        </div>
        <div style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
          <label style={label}>
            EA’s name
            <input value={form.ea_name} disabled={busy} onChange={(e) => change({ ea_name: e.target.value })} style={input} />
          </label>
          <label style={label}>
            EA’s job
            <input value={form.ea_job} disabled={busy} onChange={(e) => change({ ea_job: e.target.value })} style={input} />
          </label>
          <div style={hint}>A TOC sees this name and job.</div>
        </div>
      </div>
      {problems.length > 0 && (
        <ul role="alert" style={{ margin: '10px 0 0', paddingLeft: 18, color: '#7F1D1D' }}>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      )}
      {error && <div role="alert" style={{ color: 'crimson', marginTop: 10 }}>{error}</div>}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: changed || status === 'saved' ? 10 : 0 }}>
        {changed && (
          <>
            <button type="button" onClick={() => void save()} disabled={busy || problems.length > 0}
              style={{ background: RCS.deepNavy, color: RCS.white, border: `1px solid ${RCS.gold}`, borderRadius: 10, fontWeight: 900, padding: '6px 14px', cursor: 'pointer', opacity: busy || problems.length ? 0.6 : 1 }}>
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button type="button" disabled={busy} onClick={() => change(saved)} style={plainBtn}>Undo my changes</button>
          </>
        )}
        <span role="status" style={{ color: '#166534', fontWeight: 700 }}>{status === 'saved' ? 'Saved.' : ''}</span>
      </div>
    </div>
  );
}
