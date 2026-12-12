import {
  type DeviceData, type Draft, type Exercise, type Movement, type Plan, type Rest, type Result, type Session, type Target,
  limits, normalizePlan, patterns, stepsFor,
} from './model.ts'

const format = 'warrior-training'
const version = 1
const dayLimit = 8_640_000_000_000_000
export const maxBackupBytes = 25 * 1024 * 1024

type RecordValue = Record<string, unknown>
const record = (value: unknown): value is RecordValue => typeof value === 'object' && value !== null && !Array.isArray(value)
const string = (value: unknown, max: number) => typeof value === 'string' && value.length <= max
const nonempty = (value: unknown, max: number) => string(value, max) && Boolean((value as string).trim())
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
const timestamp = (value: unknown): value is number => integer(value, 0, dayLimit)

function validTarget(value: unknown): value is Target {
  return record(value) && integer(value.min, 1, limits.target) && integer(value.max, value.min, limits.target)
    && (value.unit === 'reps' || value.unit === 'seconds') && typeof value.perSide === 'boolean'
}

function validExercise(value: unknown): value is Exercise {
  return record(value) && nonempty(value.id, 100) && nonempty(value.name, 80)
    && patterns.some(pattern => pattern === value.pattern) && string(value.equipment, 100)
    && validTarget(value.target) && string(value.resistance, limits.resistance)
}

function validMovement(value: unknown): value is Movement {
  return record(value) && validExercise(value) && nonempty(value.exerciseId, 100)
    && typeof value.sets === 'number' && typeof value.restSeconds === 'number'
}

function list<T extends { id: string }>(value: unknown, valid: (value: unknown) => value is T): value is T[] {
  return Array.isArray(value) && value.every(valid) && new Set(value.map(item => item.id)).size === value.length
}

function validPlan(value: unknown): value is Plan {
  return record(value) && nonempty(value.id, 100) && nonempty(value.name, 80)
    && nonempty(value.focus, 40) && string(value.description, 240)
    && (value.mode === 'circuit' || value.mode === 'sets')
    && typeof value.rounds === 'number' && typeof value.roundRestSeconds === 'number'
    && list(value.movements, validMovement) && value.movements.length > 0 && value.movements.length <= limits.movements
    && (value.mode === 'circuit'
      ? integer(value.rounds, 1, limits.rounds) && integer(value.roundRestSeconds, 0, limits.restSeconds)
      : value.movements.every(move => integer(move.sets, 1, limits.sets) && integer(move.restSeconds, 0, limits.restSeconds)))
}

export function validDraft(value: unknown): value is Draft {
  return record(value) && (value.amount === null || integer(value.amount, 1, limits.target))
    && string(value.resistance, limits.resistance)
}

function validResult(value: unknown): value is Result {
  return record(value) && validDraft(value)
    && ((value.status === 'done' && value.amount !== null) || (value.status === 'skipped' && value.amount === null))
}

function validRest(value: unknown): value is Rest {
  return record(value) && integer(value.remainingMs, 0, limits.restSeconds * 1000)
    && (value.endsAt === null || timestamp(value.endsAt))
}

function validSession(value: unknown, active: boolean): value is Session {
  if (!record(value) || !nonempty(value.id, 100) || !validPlan(value.plan) || !timestamp(value.startedAt)
    || !Array.isArray(value.results) || !value.results.every(validResult)) return false

  const { draft, rest, endedAt, results } = value
  const steps = stepsFor(value.plan)
  const count = steps.length
  if (results.length > count) return false
  if (active) {
    return endedAt === null
      && (draft === null || (results.length < count && validDraft(draft)))
      && (rest === null || (results.length < count && results.at(-1)?.status === 'done'
        && steps[results.length - 1].restAfter > 0 && validRest(rest)))
  }
  return timestamp(endedAt) && endedAt >= value.startedAt
    && results.some(result => result.status === 'done') && draft === null && rest === null
}

function isData(value: unknown): value is DeviceData {
  if (!record(value) || !list(value.plans, validPlan) || !list(value.exercises, validExercise)
    || !list(value.history, (entry): entry is Session => validSession(entry, false))) return false
  const { active } = value
  return active === null || (validSession(active, true) && !value.history.some(entry => entry.id === active.id))
}

export function serializeBackup(data: DeviceData, exportedAt = Date.now()): string {
  return JSON.stringify({ format, version, exportedAt, data }, null, 2)
}

export function parseBackup(text: string): DeviceData {
  let backup: unknown
  try {
    backup = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (!record(backup) || backup.format !== format) throw new Error('Choose a Warrior Training JSON backup.')
  if (backup.version !== version) throw new Error('This backup format version is unsupported.')
  if (!timestamp(backup.exportedAt) || !isData(backup.data)) throw new Error('The backup contains invalid workout data.')
  // Earlier exports could contain incomplete inputs for the unused training
  // mode. Repair just those fields after validating every active prescription.
  const { data } = backup
  const restoreSession = (session: Session) => ({ ...session, plan: normalizePlan(session.plan) })
  return {
    plans: data.plans.map(normalizePlan),
    exercises: data.exercises,
    history: data.history.map(restoreSession),
    active: data.active && restoreSession(data.active),
  }
}

function mergeById<T extends { id: string }>(local: T[], incoming: T[]): T[] {
  const existing = new Set(local.map(item => item.id))
  return [...local, ...incoming.filter(item => !existing.has(item.id))]
}

export function mergeBackup(local: DeviceData, incoming: DeviceData): DeviceData {
  const history = mergeById(local.history, incoming.history)
  const active = local.active ?? (history.some(entry => entry.id === incoming.active?.id) ? null : incoming.active)
  return {
    plans: mergeById(local.plans, incoming.plans),
    exercises: mergeById(local.exercises, incoming.exercises),
    history: history.filter(entry => entry.id !== active?.id),
    active,
  }
}
