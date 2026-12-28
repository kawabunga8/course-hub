import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STARTING_TIMES, endAfterRemoving, lengthInMinutes, lengthsInWords, localIsoDate, planSave, problemsWith, setForDate, upcomingDates } from '../src/lib/block-times.ts'

// A set of rows as the database gives them, with seconds.
const rows = (from, to = null, times = STARTING_TIMES) => ['mon_thu', 'fri'].flatMap(day => times[day].map(p => ({
  slot: p.slot, start_time: `${p.start_time}:00`, end_time: `${p.end_time}:00`, template_key: day, effective_from: from, effective_to: to,
})))
const shorter = { ...STARTING_TIMES, mon_thu: STARTING_TIMES.mon_thu.map(p => (p.slot === 'P6' ? { ...p, end_time: '14:55' } : p)) }
// What the page does to the database: upsert the new set, then end the older ones.
const save = (db, times, from) => {
  const { rows: added, closeBefore } = planSave(db, times, from)
  const key = r => `${r.template_key} ${r.effective_from} ${r.slot}`
  return [...db.filter(r => !added.some(a => key(a) === key(r))), ...added].map(r =>
    r.effective_from < closeBefore && (!r.effective_to || r.effective_to > closeBefore) ? { ...r, effective_to: closeBefore } : r)
}
const lastBell = (db, date) => setForDate(db, 'mon_thu', date)?.periods.at(-1).end_time

test('length is worked out from start and end', () => {
  assert.equal(lengthInMinutes({ start_time: '08:30', end_time: '09:40' }), 70)
  assert.equal(lengthInMinutes({ start_time: '09:40', end_time: '08:30' }), null)
  assert.equal(lengthInMinutes({ start_time: '', end_time: '08:30' }), null)
  const words = periods => lengthsInWords(periods).map(x => `${x.name} ${x.length}`)
  assert.deepEqual(words(STARTING_TIMES.fri), ['Class 60 minutes', 'Chapel 50 minutes', 'Lunch supervision 50 minutes'])
  assert.equal(words(shorter.mon_thu)[0], 'Class 60 to 70 minutes')
})

test('CLE, Flex and lunch have their own length, because a TOC may cover them', () => {
  const words = lengthsInWords(STARTING_TIMES.mon_thu).map(x => `${x.name} ${x.length}`)
  assert.deepEqual(words, ['Class 70 minutes', 'CLE or Flex 50 minutes', 'Lunch supervision 45 minutes'])
  // The saved name must stay "Flex", which is what TOC Day Plans looks for.
  assert.ok(planSave([], STARTING_TIMES, '2027-01-06').rows.some(r => r.slot === 'Flex'))
})

test('a new set starts on its date, and earlier days keep their times', () => {
  const db = save(rows('2026-09-01'), shorter, '2027-01-06')
  assert.equal(lastBell(db, '2027-01-05'), '15:05')
  assert.equal(lastBell(db, '2027-01-06'), '14:55')
  assert.deepEqual(upcomingDates(db, '2026-12-28'), ['2027-01-06'])
})

test('saving twice for the same date replaces the set', () => {
  const db = save(save(rows('2026-09-01'), shorter, '2027-01-06'), STARTING_TIMES, '2027-01-06')
  assert.equal(db.length, 24)
  assert.equal(lastBell(db, '2027-01-06'), '15:05')
})

test('a set saved before a later one ends where the later one starts', () => {
  const db = save(save(rows('2026-09-01'), STARTING_TIMES, '2027-02-01'), shorter, '2027-01-06')
  assert.deepEqual(['2027-01-05', '2027-01-06', '2027-01-31', '2027-02-01'].map(d => lastBell(db, d)), ['15:05', '14:55', '14:55', '15:05'])
  for (const r of db) assert.ok(!r.effective_to || r.effective_to > r.effective_from)
})

test('a set saved for a past date changes only the days up to the next set', () => {
  const db = save(save(rows('2026-09-01'), STARTING_TIMES, '2026-11-01'), shorter, '2026-10-01')
  assert.deepEqual(['2026-09-30', '2026-10-01', '2026-10-31', '2026-11-01'].map(d => lastBell(db, d)), ['15:05', '14:55', '14:55', '15:05'])
})

test('saving ends a set TOC Day Plans left open, so no period has two times on one date', () => {
  // TOC's page saves with no end date even when a later set exists, and its plan maker takes any row that covers the date.
  const db = save([...rows('2026-12-20'), ...rows('2027-01-06')], shorter, '2027-01-06')
  const covering = db.filter(r => r.template_key === 'mon_thu' && r.slot === 'P6' && r.effective_from <= '2027-01-07' && (!r.effective_to || r.effective_to > '2027-01-07'))
  assert.deepEqual(covering.map(r => r.end_time), ['14:55'])
})

test('times that would mix up a day plan are refused in words', () => {
  assert.deepEqual(problemsWith(STARTING_TIMES, '2027-01-06'), [])
  const bad = (i, patch) => problemsWith({ ...STARTING_TIMES, mon_thu: STARTING_TIMES.mon_thu.map((p, n) => (n === i ? { ...p, ...patch } : p)) }, '2027-01-06')
  assert.match(bad(1, { start_time: '09:30' })[0], /P2: it starts before P1 ends/)
  assert.match(bad(1, { end_time: '09:00' })[0], /P2: the end has to be after the start/)
  assert.match(bad(0, { start_time: '' })[0], /P1: fill in both times/)
  assert.match(problemsWith(STARTING_TIMES, '')[0], /Pick the date/)
})

test('an empty table has no times to show', () => assert.equal(setForDate([], 'fri', '2027-01-06'), null))

test('today is the date where the person is', () => assert.equal(localIsoDate(new Date(2026, 11, 27, 22, 11)), '2026-12-27'))

test('removing a set lets the one before it run on to the next', () => {
  const db = save(save(rows('2026-09-01'), shorter, '2027-01-06'), STARTING_TIMES, '2027-03-01')
  assert.equal(endAfterRemoving(db, '2027-01-06'), '2027-03-01')
  assert.equal(endAfterRemoving(db, '2027-03-01'), null)
})

test('a year still being typed is not a date', () => {
  assert.match(problemsWith(STARTING_TIMES, '0027-01-06')[0], /Pick the date/)
})
