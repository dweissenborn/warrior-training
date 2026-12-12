export type Unit = 'reps' | 'seconds'
export type Mode = 'circuit' | 'sets'
export type Pattern = 'Pull' | 'Push' | 'Legs' | 'Hinge' | 'Core' | 'Power' | 'Carry' | 'Conditioning'

export interface Target {
  min: number
  max: number
  unit: Unit
  perSide: boolean
}

export interface Exercise {
  id: string
  name: string
  pattern: Pattern
  equipment: string
  target: Target
  resistance: string
}

export interface Movement extends Exercise {
  exerciseId: string
  sets: number
  restSeconds: number
}

export interface Plan {
  id: string
  name: string
  focus: string
  description: string
  mode: Mode
  rounds: number
  roundRestSeconds: number
  movements: Movement[]
}

export interface Step {
  movement: Movement
  number: number
  total: number
  restAfter: number
}

export interface Draft {
  amount: number | null
  resistance: string
}

export interface Result {
  status: 'done' | 'skipped'
  amount: number | null
  resistance: string
}

export interface Rest {
  remainingMs: number
  endsAt: number | null
}

export interface Session {
  id: string
  plan: Plan
  startedAt: number
  endedAt: number | null
  results: Result[]
  draft: Draft | null
  rest: Rest | null
}

export interface DeviceData {
  plans: Plan[]
  exercises: Exercise[]
  history: Session[]
  active: Session | null
}

export const patterns: Pattern[] = ['Pull', 'Push', 'Legs', 'Hinge', 'Core', 'Power', 'Carry', 'Conditioning']
export const limits = { movements: 30, sets: 30, rounds: 30, restSeconds: 1800, target: 3600, resistance: 80 }

export const emptyData = (): DeviceData => ({ plans: [], exercises: [], history: [], active: null })
export const newId = (): string => crypto.randomUUID()

export function target(min: number, max = min, unit: Unit = 'reps', perSide = false): Target {
  return { min, max, unit, perSide }
}

export function targetLabel(value: Target): string {
  const range = value.min === value.max ? String(value.min) : value.min + '–' + value.max
  const unit = value.unit === 'seconds' ? ' sec' : ' reps'
  return range + unit + (value.perSide ? ' / side' : '')
}

export function describeActual(result: Result, movement: Movement): string {
  if (result.status === 'skipped') return 'Skipped'
  const measure = movement.target.unit === 'seconds' ? ' sec' : ' reps'
  const amount = result.amount + measure + (movement.target.perSide ? ' / side' : '')
  return amount + (result.resistance ? ' · ' + result.resistance : '')
}

export function assignMovement(exercise: Exercise, options: Partial<Pick<Movement, 'target' | 'resistance' | 'sets' | 'restSeconds'>> = {}): Movement {
  return {
    ...exercise,
    exerciseId: exercise.id,
    id: newId(),
    sets: 3,
    restSeconds: 90,
    ...options,
  }
}

// Switching modes can hide an unfinished number input. Keep valid preferences for
// the other mode, but never save an empty or out-of-range inactive setting.
export function normalizePlan(plan: Plan): Plan {
  const count = (value: number, maximum: number) =>
    Number.isInteger(value) && value >= 1 && value <= maximum ? value : 3
  const rest = (seconds: number) =>
    Number.isInteger(seconds) && seconds >= 0 && seconds <= limits.restSeconds ? seconds : 90

  if (plan.mode === 'sets') {
    return { ...plan, rounds: count(plan.rounds, limits.rounds), roundRestSeconds: rest(plan.roundRestSeconds) }
  }
  return {
    ...plan,
    movements: plan.movements.map(movement => ({
      ...movement,
      sets: count(movement.sets, limits.sets),
      restSeconds: rest(movement.restSeconds),
    })),
  }
}

export function stepsFor(plan: Plan): Step[] {
  if (plan.mode === 'circuit') {
    return Array.from({ length: plan.rounds }, (_, round) => plan.movements.map((movement, index) => ({
      movement,
      number: round + 1,
      total: plan.rounds,
      restAfter: index === plan.movements.length - 1 ? plan.roundRestSeconds : 0,
    }))).flat()
  }
  return plan.movements.flatMap(movement => Array.from({ length: movement.sets }, (_, set) => ({
    movement,
    number: set + 1,
    total: movement.sets,
    restAfter: movement.restSeconds,
  })))
}

export function startSession(plan: Plan, now = Date.now(), id = newId()): Session {
  return { id, plan: structuredClone(normalizePlan(plan)), startedAt: now, endedAt: null, results: [], draft: null, rest: null }
}

export function logStep(session: Session, result: Result, now = Date.now()): Session {
  const steps = stepsFor(session.plan)
  const index = session.results.length
  const step = steps[index]
  if (!step || session.endedAt !== null) return session
  const shouldRest = result.status === 'done' && step.restAfter > 0 && index + 1 < steps.length
  const remainingMs = step.restAfter * 1000
  return {
    ...session,
    results: [...session.results, result],
    rest: shouldRest ? { remainingMs, endsAt: now + remainingMs } : null,
    draft: null,
  }
}

export function undoStep(session: Session): Session {
  const result = session.results.at(-1)
  if (!result || session.endedAt !== null) return session
  const draft = result.status === 'done' ? { amount: result.amount, resistance: result.resistance } : null
  return { ...session, results: session.results.slice(0, -1), draft, rest: null }
}

export function finishSession(data: DeviceData, now = Date.now()): DeviceData {
  const active = data.active
  if (!active || !active.results.some(result => result.status === 'done')) return data
  const entry = { ...active, endedAt: Math.max(active.startedAt, now), draft: null, rest: null }
  return { ...data, active: null, history: [entry, ...data.history.filter(session => session.id !== entry.id)] }
}

export function remainingTime(rest: Rest, now = Date.now()): number {
  // A wall-clock correction or a backup from a device with a different clock
  // must never inflate a countdown beyond its configured duration.
  return rest.endsAt === null ? rest.remainingMs : Math.min(rest.remainingMs, Math.max(0, rest.endsAt - now))
}

export function reviseRest(rest: Rest, action: 'pause' | 'resume' | 'extend', now = Date.now()): Rest {
  const left = remainingTime(rest, now)
  if (action === 'pause') return { remainingMs: left, endsAt: null }
  if (action === 'resume') return { remainingMs: left, endsAt: now + left }
  const next = Math.min(limits.restSeconds * 1000, left + 15000)
  return { remainingMs: next, endsAt: rest.endsAt === null ? null : now + next }
}

export function clockLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return String(minutes).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
}

export function orderedHistory(history: Session[]): Session[] {
  return [...history].sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt))
}

export function lastPerformance(history: Session[], movement: Movement) {
  for (const session of orderedHistory(history)) {
    const results = stepsFor(session.plan).flatMap((step, index) => {
      const result = session.results[index]
      const match = step.movement.exerciseId === movement.exerciseId
        && step.movement.target.unit === movement.target.unit
        && step.movement.target.perSide === movement.target.perSide
      return match && result?.status === 'done' ? [result] : []
    })
    if (results.length) return { date: session.endedAt ?? session.startedAt, results }
  }
  return null
}
