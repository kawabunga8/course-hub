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

// Names that are also everyday words. In small letters they are the word: "will pull 5 students".
const EVERYDAY = new Set(['art', 'chase', 'christian', 'drew', 'faith', 'grace', 'grant', 'hope', 'joy', 'june', 'long', 'mark', 'may', 'pat', 'rose', 'sky', 'will', 'young']);

const words = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? [];

/** The word in the job that is part of the student's name, or null. Accents and capitals don't matter. */
export function nameInJob(job: string, student: StudentName | undefined): string | null {
  if (!student) return null;
  const parts = new Set(words(`${student.first_name} ${student.last_name}`).map((w) => w.toLowerCase()).filter((w) => w.length > 1));
  return words(job).find((w) => parts.has(w.toLowerCase()) && !(EVERYDAY.has(w) && w === w.toLowerCase())) ?? null;
}

/** Why these can't be saved yet, in plain words. Empty when they can. */
export function problemsWith(h: Helpers, students: StudentName[]): string[] {
  const problems: string[] = [];
  const student = students.find((s) => s.id === h.ta_student_id);
  if (h.ta_job.trim() && !h.ta_student_id) problems.push('Pick the student TA, or clear the TA’s job. If this person is an adult, use the EA boxes.');
  if (h.ta_student_id && !student) problems.push('The student TA isn’t in the list any more. Pick another student, or choose No TA.');
  const found = nameInJob(h.ta_job, student);
  if (found) problems.push(`The TA’s job says “${found}”, which is part of the student’s name. A TOC would see it, so take it out.`);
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
