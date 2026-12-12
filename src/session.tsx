import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Icon } from './icons.tsx'
import { resistanceOptions } from './catalog.ts'
import {
  clockLabel, describeActual, lastPerformance, limits, orderedHistory, remainingTime, stepsFor, targetLabel,
  type Draft, type Movement, type Rest, type Result, type Session,
} from './model.ts'
import { Back, elapsedLabel, fullDate, Modal, ResistanceInput, shortDate, Title } from './ui.tsx'

type RestAction = 'pause' | 'resume' | 'extend' | 'skip'
type SessionAction = 'undo' | 'finish' | 'discard'

function useTime() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const sync = () => setNow(Date.now())
    const interval = window.setInterval(sync, 250)
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  return now
}

function Elapsed({ start }: { start: number }) {
  const seconds = Math.floor(Math.max(0, useTime() - start) / 1000)
  return <span className="elapsed" role="timer" aria-label="Elapsed workout time"><Icon name="clock" />{clockLabel(seconds)}</span>
}

function RestTimer({ rest, onChange, busy }: { rest: Rest; onChange: (action: RestAction) => void; busy: boolean }) {
  const remaining = Math.ceil(remainingTime(rest, useTime()) / 1000)
  const done = remaining === 0
  const paused = rest.endsAt === null
  return <section className="rest-panel" aria-label="Rest timer">
    <div className="rest-clock">
      <span className="plan-icon plan-icon--bolt"><Icon name="clock" /></span>
      <div><p aria-live="polite">{done ? 'Rest complete' : paused ? 'Rest paused' : 'Rest timer'}</p><strong role="timer" aria-label="Remaining rest">{clockLabel(remaining)}</strong></div>
    </div>
    <div className="rest-actions">
      {!done && <button className="icon-button" aria-label={paused ? 'Resume timer' : 'Pause timer'} disabled={busy} onClick={() => onChange(paused ? 'resume' : 'pause')}><Icon name={paused ? 'play' : 'pause'} /></button>}
      <button className="button secondary" disabled={busy} onClick={() => onChange('extend')}>+15 sec</button>
      <button className="button secondary" disabled={busy} onClick={() => onChange('skip')}>{done ? 'Dismiss' : 'Skip rest'}</button>
    </div>
  </section>
}

function LogForm({ initial, movement, past, busy, onDraft: saveDraft, onLog }: {
  initial: Draft
  movement: Movement
  past: ReturnType<typeof lastPerformance>
  busy: boolean
  onDraft: (draft: Draft) => Promise<boolean>
  onLog: (result: Result) => void
}) {
  const [amount, setAmount] = useState(initial.amount === null ? '' : String(initial.amount))
  const [resistance, setResistance] = useState(initial.resistance)
  const pending = useRef(0)
  const onDraft = (draft: Draft) => {
    pending.current++
    void saveDraft(draft).finally(() => { pending.current-- })
  }
  // Respect edits made in another window without replaying our own keystrokes
  // as each pending IndexedDB transaction completes.
  useEffect(() => {
    if (!pending.current) {
      setAmount(initial.amount === null ? '' : String(initial.amount))
      setResistance(initial.resistance)
    }
  }, [initial.amount, initial.resistance])
  const value = Number(amount)
  const valid = Number.isInteger(value) && value >= 1 && value <= limits.target
  const measure = (movement.target.unit === 'reps' ? 'Repetitions' : 'Seconds') + (movement.target.perSide ? ' per side' : '')

  const recordAmount = (next: string) => {
    const parsed = Number(next)
    setAmount(next)
    onDraft({ amount: Number.isInteger(parsed) && parsed >= 1 && parsed <= limits.target ? parsed : null, resistance })
  }
  const changeLoad = (next: string) => {
    setResistance(next)
    onDraft({ amount: valid ? value : null, resistance: next })
  }
  const choices = resistanceOptions.filter(option => {
    if (/kettlebell/i.test(movement.equipment)) return /^\d+ lb KB$/.test(option)
    if (/plyo box/i.test(movement.equipment)) return option.endsWith(' box')
    return option === 'Bodyweight' || /^\d+ lb vest$/.test(option)
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (valid && !busy) onLog({ status: 'done', amount: value, resistance: resistance.trim() })
  }

  return <form className="stack log-form" onSubmit={submit}>
    <div className="fields-two log-fields">
      <div className="field">
        <span><label htmlFor="amount">{measure}</label></span>
        <div className="stepper">
          <button type="button" aria-label={'Decrease ' + measure.toLowerCase()} onClick={() => recordAmount(String(value - 1))} disabled={!valid || value <= 1}><Icon name="minus" /></button>
          <input id="amount" type="number" inputMode="numeric" value={amount} min={1} max={limits.target} required onFocus={event => event.target.select()} onChange={event => recordAmount(event.target.value)} />
          <button type="button" aria-label={'Increase ' + measure.toLowerCase()} onClick={() => recordAmount(String(valid ? value + 1 : 1))} disabled={value >= limits.target}><Icon name="plus" /></button>
        </div>
      </div>
      <ResistanceInput value={resistance} onChange={changeLoad} />
    </div>
    <div className="load-choices" role="group" aria-label="Quick resistance">
      {choices.map(option => <button className="chip" key={option} type="button" aria-pressed={resistance === option} onClick={() => changeLoad(option)}>{option === 'Bodyweight' ? 'BW' : option}</button>)}
    </div>
    {past && <div className="last-performance">
      <Icon name="history" />
      <div><strong>Last time · {shortDate(past.date)}</strong><p>{past.results.map(result => describeActual(result, movement)).join(' / ')}</p></div>
    </div>}
    <div className="action-row">
      <button className="button primary" disabled={!valid || busy}><Icon name="check" /> Log set</button>
      <button type="button" className="button secondary" disabled={busy} onClick={() => onLog({ status: 'skipped', amount: null, resistance: '' })}>Skip set</button>
    </div>
  </form>
}

export function SessionScreen({ session, history, busy, onBack, onLog, onDraft, onRest, onAction }: {
  session: Session; history: Session[]; busy: boolean
  onBack: () => void
  onLog: (result: Result) => void
  onDraft: (draft: Draft) => Promise<boolean>
  onRest: (action: RestAction) => void
  onAction: (action: SessionAction) => void
}) {
  const [confirm, setConfirm] = useState<'finish' | 'discard' | null>(null)
  const steps = stepsFor(session.plan)
  const progress = session.results.length
  const step = steps[progress]
  const movement = step?.movement
  const logged = session.results.filter(result => result.status === 'done').length
  const skipped = progress - logged
  const remaining = steps.length - progress
  const next = steps[progress + 1]

  let lastLoad
  for (let i = progress - 1; i >= 0; i--) {
    if (steps[i].movement.id === movement?.id && session.results[i].status === 'done') {
      lastLoad = session.results[i].resistance
      break
    }
  }
  return <>
    <div className="session-top"><Back label="Training" onClick={onBack} /><Elapsed start={session.startedAt} /></div>
    <Title title={session.plan.name} />
    <section className="workout-progress" aria-label="Workout progress">
      <span>{progress} of {steps.length} steps · <strong>{Math.floor(100 * progress / steps.length)}%</strong></span>
      <span>{logged} logged{skipped > 0 && ' · ' + skipped + ' skipped'}</span>
      <progress value={progress} max={steps.length} aria-label="Steps completed or skipped" />
    </section>
    {session.rest && <RestTimer rest={session.rest} onChange={onRest} busy={busy} />}
    {movement && step ? <section className="panel active-movement">
      <div className="active-heading" aria-live="polite" aria-atomic="true">
        <p className="eyebrow">{session.plan.mode === 'circuit' ? 'Round' : 'Set'} {step.number} of {step.total}</p>
        <h2>{movement.name}</h2>
        <p className="muted">{targetLabel(movement.target)}{movement.resistance && ' · ' + movement.resistance}</p>
      </div>
      <LogForm key={session.id + '/' + progress} initial={session.draft ?? { amount: movement.target.min, resistance: lastLoad ?? movement.resistance }}
        movement={movement} past={lastPerformance(history, movement)} busy={busy} onDraft={onDraft} onLog={onLog} />
    </section> : <section className="panel padded stack">
      <span className="plan-icon"><Icon name="check" /></span>
      <h2>{logged ? 'Workout complete' : 'All movements skipped'}</h2>
      <p className="muted">{logged ? 'Save your results to workout history.' : 'Undo a skip to log a set, or discard this session.'}</p>
      {logged > 0 && <button className="button primary" disabled={busy} onClick={() => onAction('finish')}>Save workout to history</button>}
    </section>}
    {next && <p className="next-movement"><span>Up next</span> {next.movement.name}{session.plan.mode === 'sets' && ' · Set ' + next.number}</p>}
    <details className="panel exercise-progress">
      <summary>
        <Icon name="layers" />
        <strong>Exercises ({session.plan.movements.length})</strong>
        <span>{logged}/{steps.length} sets done</span>
        <Icon name="down" />
      </summary>
      <ol className="logged-list">
        {session.plan.movements.map(item => {
          const results = steps.flatMap((entry, index) => entry.movement.id === item.id && session.results[index] ? [session.results[index]] : [])
          const total = session.plan.mode === 'circuit' ? session.plan.rounds : item.sets
          const count = results.filter(entry => entry.status === 'done').length
          return <li key={item.id} aria-current={movement?.id === item.id ? 'step' : undefined}>
            <span><strong>{item.name}</strong>
              <small>{results.length ? results.map(entry => describeActual(entry, item)).join(' / ') : targetLabel(item.target)}</small>
            </span>
            <span>{count}/{total}{count !== results.length && <small>{results.length - count} skipped</small>}</span>
          </li>
        })}
      </ol>
    </details>
    <div className="session-controls">
      <button className="button text-button" disabled={busy || !progress} onClick={() => onAction('undo')}><Icon name="undo" /> Undo last step</button>
      {logged > 0 && remaining > 0 && <button className="button text-button" disabled={busy} onClick={() => setConfirm('finish')}>Finish early</button>}
      <button className="button text-button danger" disabled={busy} onClick={() => setConfirm('discard')}>Discard session</button>
    </div>
    {confirm && <Modal title={confirm === 'finish' ? 'Finish this workout?' : 'Discard this session?'} onClose={() => setConfirm(null)}>
      <p className="muted">{confirm === 'finish' ? 'Your logged sets will go into history. Remaining steps will be left unlogged.' : 'This removes the in-progress workout and its logged sets.'}</p>
      <div className="action-row">
        <button className="button secondary" onClick={() => setConfirm(null)}>Keep training</button>
        <button className={'button ' + (confirm === 'finish' ? 'primary' : 'danger-button')} disabled={busy} onClick={() => { onAction(confirm); setConfirm(null) }}>{confirm === 'finish' ? 'Save to history' : 'Discard workout'}</button>
      </div>
    </Modal>}
  </>
}

export function History({ history, onTrain }: { history: Session[]; onTrain: () => void }) {
  const ordered = orderedHistory(history)
  return <>
    <Title title="Workout history" description="Review the reps, time, and resistance you logged." />
    {ordered.length === 0 ? <section className="panel empty-state">
      <span className="plan-icon"><Icon name="history" /></span><h2>No workouts yet</h2>
      <p className="muted">Finish a session to see your results here.</p>
      <button className="button primary" onClick={onTrain}>Train</button>
    </section> : <div className="history-list">
      {ordered.map(session => {
        const steps = stepsFor(session.plan)
        const done = session.results.filter(result => result.status === 'done').length
        const skipped = session.results.length - done
        return <details className="panel history-card" key={session.id}>
          <summary>
            <span className="plan-icon"><Icon name="calendar" /></span>
            <span><strong>{session.plan.name}</strong><small>{fullDate(session.endedAt ?? session.startedAt)}</small></span>
            <span className="history-count">{done} sets logged <Icon name="down" /></span>
          </summary>
          <div className="history-detail">
            <p className="muted">{elapsedLabel(session.startedAt, session.endedAt ?? session.startedAt)} · {done} logged{skipped ? ' · ' + skipped + ' skipped' : ''}{steps.length > session.results.length ? ' · ' + (steps.length - session.results.length) + ' unlogged' : ''}</p>
            <ol className="logged-list">
              {session.results.map((result, index) => {
                const { movement, number } = steps[index]
                return <li key={index}>
                  <span><strong>{movement.name}</strong><small>{session.plan.mode === 'circuit' ? 'Round' : 'Set'} {number}</small></span>
                  <span className={result.status === 'skipped' ? 'muted' : ''}>{describeActual(result, movement)}</span>
                </li>
              })}
            </ol>
          </div>
        </details>
      })}
    </div>}
  </>
}
