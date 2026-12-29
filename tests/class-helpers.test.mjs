import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NO_HELPERS, canBeTa, changedPart, nameInJob, problemsWith, sameHelpers, studentLabels, toForm, toRow } from '../src/lib/class-helpers.ts'

// Every name here is made up.
const student = (first_name, last_name, id = 's1', student_number = null) => ({ id, first_name, last_name, student_number })
const wren = student('Wren', 'Oakley')
const found = (first, last, job) => nameInJob(job, student(first, last))
const helpers = patch => ({ ...NO_HELPERS, ...patch })
const problems = patch => problemsWith(helpers(patch), [wren, student('Zoë', 'Fernwick', 's2')])

test('a class can have a TA, an EA, both or neither, and each comes back the same', () => {
  const ta = { ta_student_id: 's1', ta_job: 'takes 5 students to the hallway' }
  const ea = { ea_name: 'Ms. Willow', ea_job: 'helps at the back table' }
  for (const set of [ta, ea, { ...ta, ...ea }, {}, { ta_student_id: 's1' }, { ea_name: 'Ms. Willow' }]) {
    assert.deepEqual(problems(set), [])
    assert.deepEqual(toForm(toRow('g1', helpers(set))), helpers(set))
  }
  assert.deepEqual(toForm(undefined), NO_HELPERS)
})

test('empty boxes are saved as nothing, and the ends are tidied', () => {
  assert.deepEqual(toRow('g1', helpers({ ta_job: '  ', ea_name: ' Ms. Willow ' })),
    { teaching_group_id: 'g1', ta_student_id: null, ta_job: null, ea_name: 'Ms. Willow', ea_job: null })
})

test('a change in any one box counts as a change, but a space at the end does not', () => {
  for (const key of Object.keys(NO_HELPERS)) assert.equal(sameHelpers(NO_HELPERS, helpers({ [key]: 'x' })), false, key)
  assert.equal(sameHelpers(helpers({ ta_job: 'books' }), helpers({ ta_job: 'books ' })), true)
})

test("a job with the student's first or last name is found", () => {
  for (const job of ['Wren hands out books', 'helps OAKLEY', 'wren', "Wren's group", 'Wren’s group', '(Wren)', 'books/Wren', 'Wren_group']) assert.ok(nameInJob(job, wren), job)
  for (const job of ['', 'hands out books', 'takes 5 students to the hallway']) assert.equal(nameInJob(job, wren), null, job)
  assert.equal(nameInJob('Wren hands out books', undefined), null)
})

test('accents and capitals do not hide a name', () => {
  assert.equal(found('Zoë', 'Fernwick', 'helps zoe'), 'zoe')
  assert.ok(found('Zoe', 'Fernwick', 'ZOË helps'))
  assert.equal(found('Renée', 'Fernwick', 'renee helps'), 'renee', 'an accent in the middle of a name')
  assert.ok(found('Zoe\u0308', 'Fernwick', 'Zo\u00eb helps'), 'the same letter stored two ways')
})

test('either half of a two-part name is found, and so is a two-letter name', () => {
  for (const job of ['Anne-Marie helps', 'anne helps', 'Marie helps', 'Smith–Jones', 'jones']) assert.ok(found('Anne-Marie', 'Smith-Jones', job), job)
  assert.ok(found('Mary Lou', 'Fernwick', 'Lou helps'))
  assert.ok(found('Dara', "O'Dell", 'O’Dell helps'))
  assert.ok(found('Bo', 'Li', 'bo helps'))
})

test('names in other alphabets are found when they stand alone', () => {
  assert.ok(found('Иван', 'Лесной', 'иван helps'))
  assert.ok(found('민준', '김', '민준 helps'))
})

test('a longer word that only contains the name is fine', () => {
  assert.equal(found('Art', 'Vane', 'Artist helper'), null)
  assert.equal(found('Al', 'Oak', 'also helps in the hall by the oaken door'), null)
})

test('a name that is an everyday word is always found, because a TOC would see it', () => {
  for (const [first, last, job] of [['Will', 'Vane', 'Will take 5 students'], ['Hope', 'Vane', 'hope hands out books'], ['Wren', 'Hall', 'helps in the hall']]) assert.ok(found(first, last, job), job)
})

test('what cannot be saved is refused in words', () => {
  assert.match(problems({ ta_student_id: 's1', ta_job: 'Wren hands out books' }).join(), /says “Wren”, which is part of the student TA’s name/)
  assert.match(problems({ ta_job: 'hands out books' }).join(), /Pick the student TA/)
  assert.match(problems({ ta_student_id: 'gone' }).join(), /isn’t in the list any more/)
  assert.match(problems({ ea_job: 'back table' }).join(), /Type the EA’s name/)
  assert.deepEqual(problems({ ta_job: ' ', ea_job: ' ' }), [])
  // Another student's name is not this check's job, and picking that student brings it up.
  assert.deepEqual(problems({ ta_student_id: 's1', ta_job: 'helps Zoe' }), [])
  assert.equal(problems({ ta_student_id: 's2', ta_job: 'helps Zoe' }).length, 1)
})

test('two students with one name are told apart by student number', () => {
  const labels = studentLabels([student('Wren', 'Oakley', 'a', '101'), student('Wren', 'Oakley', 'b', '102'), student('Zoë', 'Fernwick', 'c', '103')])
  assert.deepEqual([...labels.values()], ['Oakley, Wren (101)', 'Oakley, Wren (102)', 'Fernwick, Zoë'])
})

const spellings = [
  ['a name typed with no apostrophe', 'Wren', 'Oakley', 'Wrens group'],
  ['a hyphenated name typed as one word', 'Anne-Marie', 'Smith-Jones', 'Annemarie helps'],
  ['a one-word name typed with a hyphen', 'Annemarie', 'Fernwick', 'Anne-Marie helps'],
  ["O'Dell typed as ODell", 'Dara', "O'Dell", 'ODell helps'],
  ['ł typed as l', 'Łukasz', 'Bjørnvik', 'Lukasz helps'],
  ['ø typed as o', 'Łukasz', 'Bjørnvik', 'bjornvik helps'],
  ['a Japanese name with no space after it', '美咲', '山田', '美咲が手伝う'],
]
for (const [what, first, last, job] of spellings) test(`${what} is found`, () => assert.ok(found(first, last, job)))

test('small words are fine: "de la" in a longer name, and "this" for a student called Thi', () => {
  assert.equal(found('Wren', 'de la Oakley', 'sets out crème de la crème'), null)
  assert.ok(found('Wren', 'de la Oakley', 'helps Oakley'))
  assert.equal(found('Thi', 'Vane', 'does this first'), null)
})

test("the EA's job can't name the student TA either", () => {
  assert.match(problems({ ta_student_id: 's1', ea_name: 'Ms. Willow', ea_job: 'works with Wren' }).join(), /The EA’s job says “Wren”/)
})

test('saving sends only the half that changed, so another tab keeps its half', () => {
  const before = helpers({ ta_student_id: 's1', ta_job: 'books' })
  assert.deepEqual(changedPart('g1', { ...before, ea_name: 'Ms. Willow' }, before), { teaching_group_id: 'g1', ea_name: 'Ms. Willow', ea_job: null })
  // The student and the job go together, because the job is checked against the student.
  assert.deepEqual(changedPart('g1', { ...before, ta_job: 'pencils' }, before), { teaching_group_id: 'g1', ta_student_id: 's1', ta_job: 'pencils' })
})

test('students who graduated before the year are left out, unless one is already saved', () => {
  const none = new Set()
  assert.equal(canBeTa({ id: 'a', graduated_year: '2025-26' }, '2026-27', none), false)
  assert.equal(canBeTa({ id: 'a', graduated_year: '2025-26' }, '2025-26', none), true)
  assert.equal(canBeTa({ id: 'a', graduated_year: null }, '2026-27', none), true)
  assert.equal(canBeTa({ id: 'a', graduated_year: '2025-26' }, '2026-27', new Set(['a'])), true)
})

test('a small word is still found when it is part of the first name', () => {
  assert.ok(found('Van Anh', 'Oakley', 'Van helps with books'))
})

test('a short name with an "s" is found, and "in a group" is fine for a student called Ina', () => {
  assert.ok(found('Ben', 'Vane', 'Bens group'))
  assert.equal(found('Ina', 'Vane', 'works in a group'), null)
})

test("the EA box can't hold the student TA's whole name, but an EA may share a last name", () => {
  assert.match(problems({ ta_student_id: 's1', ea_name: 'Wren Oakley' }).join(), /is the student TA’s name/)
  assert.deepEqual(problems({ ta_student_id: 's1', ea_name: 'Ms. Oakley' }), [])
})
