import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog, templates } from '../src/catalog.ts'
import { emptyData, finishSession, lastPerformance, logStep, normalizePlan, remainingTime, reviseRest, startSession, stepsFor, undoStep } from '../src/model.ts'
import { mergeBackup, parseBackup, serializeBackup } from '../src/backup.ts'

const [warrior, straight] = templates
const result = { status: 'done', amount: 6, resistance: '15 lb vest' }
const skipped = { status: 'skipped', amount: null, resistance: '' }

test('seven distinct runnable templates include the original eight-station circuit', () => {
  assert.equal(templates.length, 7)
  assert.equal(new Set(templates.map(plan => plan.id)).size, 7)
  assert(templates.every(plan => plan.movements.every(move => catalog.some(exercise => exercise.id === move.exerciseId))))
  assert.deepEqual(warrior.movements.map(move => [move.exerciseId, move.target.min, move.resistance]), [
    ['pull-up', 8, 'Bodyweight'], ['deficit-push-up', 15, 'Bodyweight'], ['dip', 10, 'Bodyweight'],
    ['goblet-squat', 15, '50 lb KB'], ['swing', 20, '50 lb KB'], ['box-jump', 6, '20 in box'],
    ['hanging-leg-raise', 12, 'Bodyweight'], ['burpee', 10, 'Bodyweight'],
  ])
  const steps = stepsFor(warrior)
  assert.equal(steps.length, 24)
  assert.equal(steps[6].restAfter, 0)
  assert.equal(steps[7].restAfter, 90)
  assert.equal(steps[8].number, 2)
  assert.equal(steps[8].movement.exerciseId, 'pull-up')
})

test('straight sets repeat the movement and start its configured rest after logging', () => {
  const steps = stepsFor(straight)
  assert.deepEqual(steps.slice(0, 4).map(step => step.number), [1, 2, 3, 4])
  assert(steps.slice(0, 4).every(step => step.movement.exerciseId === 'weighted-pull-up'))
  const active = startSession(straight, 1000, 'one')
  const logged = logStep(active, result, 2000)
  assert.deepEqual(logged.rest, { remainingMs: 120000, endsAt: 122000 })
  assert.deepEqual(undoStep(logged).draft, { amount: 6, resistance: '15 lb vest' })
  assert.equal(logStep(active, skipped).rest, null)
})

test('round rest survives a backup and pause, extend and resume use elapsed time', () => {
  let active = startSession(warrior, 0, 'circuit')
  for (let station = 0; station < 8; station++) active = logStep(active, result, 2000)
  const copy = parseBackup(serializeBackup({ ...emptyData(), active }, 2000))
  assert.equal(remainingTime(copy.active.rest, 42000), 50000)
  const paused = reviseRest(copy.active.rest, 'pause', 42000)
  assert.equal(remainingTime(paused, 322000), 50000)
  const extended = reviseRest(paused, 'extend', 322000)
  const resumed = reviseRest(extended, 'resume', 323000)
  assert.equal(remainingTime(resumed, 388000), 0)
})

test('finishing early records actual values once and exposes previous performance', () => {
  const completed = logStep(startSession(straight, 500, 'workout'), result, 800)
  const saved = finishSession({ ...emptyData(), active: completed }, 1300)
  assert.equal(saved.active, null)
  assert.equal(saved.history.length, 1)
  assert.equal(saved.history[0].rest, null)
  assert.deepEqual(lastPerformance(saved.history, straight.movements[0]), { date: 1300, results: [result] })
  assert.deepEqual(finishSession(saved), saved)
})

test('backup merge is idempotent and does not resurrect a completed session', () => {
  const active = logStep(startSession(warrior, 250, 'backup'), result, 300)
  const local = finishSession({ ...emptyData(), active, plans: [warrior] }, 400)
  const incoming = { ...emptyData(), plans: [{ ...warrior, name: 'Changed' }, straight], active }
  const merged = mergeBackup(local, incoming)
  assert.equal(merged.active, null)
  assert.equal(merged.history.length, 1)
  assert.deepEqual(merged.plans.map(plan => plan.name), [warrior.name, straight.name])
  assert.deepEqual(mergeBackup(merged, incoming), merged)
})

test('malformed, duplicate, and incompatible backup data is rejected', () => {
  assert.throws(() => parseBackup('{'), /not valid JSON/)
  const backup = JSON.parse(serializeBackup(emptyData(), 0))
  assert.throws(() => parseBackup(JSON.stringify({ ...backup, version: 2 })), /unsupported/)
  for (const plans of [[{ ...warrior, rounds: -1 }], [warrior, warrior]]) {
    assert.throws(() => parseBackup(JSON.stringify({ ...backup, data: { ...emptyData(), plans } })), /invalid workout data/)
  }
})

test('switching modes with an unfinished setting leaves workout backups recoverable', () => {
  const circuit = structuredClone(warrior)
  circuit.movements[0].sets = 0
  circuit.movements[0].restSeconds = -10
  circuit.movements[1].sets = 8
  circuit.movements[1].restSeconds = 0
  const sets = { ...straight, rounds: 0, roundRestSeconds: 2000 }
  const repaired = normalizePlan(circuit)
  assert.equal(repaired.movements[0].sets, 3)
  assert.equal(repaired.movements[0].restSeconds, 90)
  assert.equal(repaired.movements[1].sets, 8)
  assert.equal(repaired.movements[1].restSeconds, 0)
  assert.equal(circuit.movements[0].sets, 0)
  const active = startSession(sets, 0, 'unfinished')
  assert.equal(active.plan.rounds, 3)
  assert.equal(active.plan.roundRestSeconds, 90)
  const oldBackup = serializeBackup({ ...emptyData(), plans: [circuit, sets], active: { ...active, plan: sets } })
  const restored = parseBackup(oldBackup)
  assert.deepEqual(restored.plans, [repaired, normalizePlan(sets)])
  assert.deepEqual(restored.active, active)
  assert.deepEqual(parseBackup(serializeBackup(restored)), restored)

  const invalidSets = { ...circuit, mode: 'sets' }
  const invalidRounds = { ...sets, mode: 'circuit' }
  for (const plan of [invalidSets, invalidRounds]) {
    assert.throws(() => parseBackup(serializeBackup({ ...emptyData(), plans: [plan] })), /invalid workout data/)
  }
})

test('clock changes cannot inflate a paused timer or corrupt a backup', () => {
  const session = logStep(startSession(straight, 3600000, 'clock'), result, 3610000)
  const rest = reviseRest(session.rest, 'pause', 10000)
  assert.equal(rest.remainingMs, 120000)
  const state = { ...emptyData(), active: { ...session, rest } }
  assert.deepEqual(parseBackup(serializeBackup(state)), state)
})

test('recovery rejects impossible rest timers and retains valid drafts', () => {
  const rest = { endsAt: null, remainingMs: 30000 }
  const first = startSession(warrior, 0, 'first')
  const afterStation = logStep(first, result, 1000)
  const afterSkip = logStep(startSession(straight, 0, 'second'), skipped, 1000)
  for (const session of [first, afterStation, afterSkip]) {
    const backup = serializeBackup({ ...emptyData(), active: { ...session, rest } })
    assert.throws(() => parseBackup(backup), /invalid workout data/)
  }
  const draft = { amount: null, resistance: '22 lb vest' }
  const state = { ...emptyData(), active: { ...afterStation, draft } }
  assert.deepEqual(parseBackup(serializeBackup(state)), state)
})
