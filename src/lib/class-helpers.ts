// Who helps in a class: a student TA, an EA, both or neither. Kept in public.class_helpers, one row per teaching group.
// TOC Day Plans shows a TA's job and never the name, so a job that names the student isn't saved.

export type Helpers = { ta_student_id: string; ta_job: string; ea_name: string; ea_job: string };
export type HelperRow = { teaching_group_id: string } & { [K in keyof Helpers]: string | null };
export type StudentName = { id: string; first_name: string; last_name: string };

export const NO_HELPERS: Helpers = { ta_student_id: '', ta_job: '', ea_name: '', ea_job: '' };

/** A saved row as the boxes show it. */
export const toForm = (row: HelperRow | undefined): Helpers => ({
  ta_student_id: row?.ta_student_id ?? '',
  ta_job: row?.ta_job ?? '',
  ea_name: row?.ea_name ?? '',
  ea_job: row?.ea_job ?? '',
});

const blankToNull = (s: string) => s.trim() || null;
export const toRow = (teaching_group_id: string, h: Helpers): HelperRow => ({
  teaching_group_id,
  ta_student_id: h.ta_student_id || null,
  ta_job: blankToNull(h.ta_job),
  ea_name: blankToNull(h.ea_name),
  ea_job: blankToNull(h.ea_job),
});

export const sameHelpers = (a: Helpers, b: Helpers) =>
  (Object.keys(NO_HELPERS) as Array<keyof Helpers>).every((k) => a[k].trim() === b[k].trim());

/** What to save: only the half that changed, so a TA saved in one tab doesn't wipe an EA saved in another. */
export function changedPart(id: string, now: Helpers, before: Helpers): Partial<HelperRow> & { teaching_group_id: string } {
  const { teaching_group_id, ta_student_id, ta_job, ea_name, ea_job } = toRow(id, now);
  const ta = now.ta_student_id !== before.ta_student_id || now.ta_job.trim() !== before.ta_job.trim();
  const ea = now.ea_name.trim() !== before.ea_name.trim() || now.ea_job.trim() !== before.ea_job.trim();
  return { teaching_group_id, ...(ta && { ta_student_id, ta_job }), ...(ea && { ea_name, ea_job }) };
}

/** Students to pick from: not those who graduated before this school year, unless one is already saved as a TA. */
export function canBeTa(s: { id: string; graduated_year?: string | null }, schoolYear: string, savedIds: Set<string>): boolean {
  return savedIds.has(s.id) || !s.graduated_year || !(parseInt(s.graduated_year, 10) < parseInt(schoolYear, 10));
}

// Letters that don't split into a plain letter and an accent.
const PLAIN: Record<string, string> = { ł: 'l', ø: 'o', đ: 'd', ð: 'd', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th' };
const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[łøđðıßæœþ]/g, (c) => PLAIN[c]);
const wordsOf = (text: string) => text.normalize('NFC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
// Small words inside longer last names, such as "de la". They aren't the name by themselves.
const JOINERS = new Set(['al', 'da', 'de', 'del', 'der', 'di', 'dos', 'du', 'el', 'la', 'le', 'van', 'von']);
// Chinese, Japanese and Korean are written without a space after a name.
// Everyday words that look like a short name with an "s" on the end (Thi, Doe).
const NOT_A_NAME = new Set(['this', 'does']);
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/**
 * The part of the text that is the student's first or last name, or null.
 * It finds a name with an "s" on the end, and one that is split or joined ("Anne-Marie", "Annemarie").
 * A name that is also a word ("Will", "Hope") is always found. Saving it by mistake is worse than typing another word.
 */
export function nameInJob(job: string, student: StudentName | undefined): string | null {
  if (!student) return null;
  const names = new Set<string>();
  for (const name of [student.first_name, student.last_name]) {
    const parts = wordsOf(name).map(fold);
    names.add(parts.join(''));
    for (const part of parts) if (part.length > 1 && !(name === student.last_name && parts.length > 1 && JOINERS.has(part))) names.add(part);
  }
  names.delete('');
  const isName = (w: string) => names.has(w) || (w.length > 3 && w.endsWith('s') && !NOT_A_NAME.has(w) && names.has(w.slice(0, -1)));

  const typed = wordsOf(job);
  for (let size = 1; size <= 4; size++) {
    for (let i = 0; i + size <= typed.length; i++) {
      const run = typed.slice(i, i + size);
      const joined = fold(run.join(''));
      // "in a group" doesn't name a student called Ina.
      if ((size === 1 || joined.length > 4) && isName(joined)) return run.join(' ');
    }
  }
  const all = fold(typed.join(''));
  return [...names].find((n) => n.length > 1 && NO_SPACES.test(n) && all.includes(n)) ?? null;
}

/** Why these can't be saved yet, in plain words. Empty when they can. */
export function problemsWith(h: Helpers, students: StudentName[]): string[] {
  const problems: string[] = [];
  const student = students.find((s) => s.id === h.ta_student_id);
  if (h.ta_job.trim() && !h.ta_student_id) problems.push('Pick the student TA, or clear the TA’s job. If this person is an adult, use the EA boxes.');
  if (h.ta_student_id && !student) problems.push('The student TA isn’t in the list any more. Pick another student, or choose No TA.');
  for (const [whose, job] of [['TA', h.ta_job], ['EA', h.ea_job]]) {
    const found = nameInJob(job, student);
    if (found) problems.push(`The ${whose}’s job says “${found}”, which is part of the student TA’s name. A TOC would see it, so use other words.`);
  }
  // An EA may share a last name with the student, so only the student's whole name is refused here.
  if (student && nameInJob(h.ea_name, { ...student, last_name: '' }) && nameInJob(h.ea_name, { ...student, first_name: '' })) {
    problems.push('The EA’s name is the student TA’s name. A TOC would see it, so take it out.');
  }
  if (h.ea_job.trim() && !h.ea_name.trim()) problems.push('Type the EA’s name, or clear the EA’s job.');
  return problems;
}

/** "Last, First". Two students with the same name also show their student number. */
export function studentLabels(students: Array<StudentName & { student_number?: string | null }>): Map<string, string> {
  const plain = (s: StudentName) => `${s.last_name}, ${s.first_name}`;
  const count = new Map<string, number>();
  for (const s of students) count.set(plain(s), (count.get(plain(s)) ?? 0) + 1);
  return new Map(students.map((s) => [s.id, count.get(plain(s))! > 1 && s.student_number ? `${plain(s)} (${s.student_number})` : plain(s)]));
}
