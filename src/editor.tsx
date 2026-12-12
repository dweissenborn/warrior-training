import { type FormEvent, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './icons.tsx'
import { equipment } from './catalog.ts'
import { assignMovement, limits, newId, normalizePlan, patterns, target, targetLabel, type Exercise, type Movement, type Plan, type Target } from './model.ts'
import { Back, Modal, ResistanceInput, Title } from './ui.tsx'
import './editor.css'

function ExerciseList({ exercises, select }: { exercises: Exercise[]; select?: (exercise: Exercise) => void }) {
  const [query, setQuery] = useState('')
  const [pattern, setPattern] = useState('All')
  const search = query.toLowerCase().trim()
  const matches = exercises.filter(exercise =>
    (pattern === 'All' || exercise.pattern === pattern)
      && (exercise.name + ' ' + exercise.equipment).toLowerCase().includes(search))

  return <>
    <label className="search-field">
      <Icon name="search" />
      <input type="search" aria-label="Search exercises" placeholder="Search exercises or equipment" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <div className="filters" role="group" aria-label="Movement pattern">
      {['All', ...patterns].map(item => <button type="button" className="chip" aria-pressed={pattern === item} key={item} onClick={() => setPattern(item)}>{item}</button>)}
    </div>
    <ul className="exercise-list">
      {matches.map(exercise => <li key={exercise.id}>
        {select ? <button className="exercise-pick" onClick={() => select(exercise)}>
          <span><strong>{exercise.name}</strong><small>{exercise.equipment || exercise.pattern} · {targetLabel(exercise.target)}</small></span>
          <Icon name="plus" />
        </button> : <div className="exercise-row">
          <span><strong>{exercise.name}</strong><small>{exercise.equipment || exercise.pattern} · {targetLabel(exercise.target)}</small></span>
          <span className="small-label">{exercise.pattern}</span>
        </div>}
      </li>)}
    </ul>
    {!matches.length && <p className="muted empty-line">No exercises match that search.</p>}
  </>
}

function NumberField({ label, value, min = 1, max, onChange }: {
  label: string; value: number; min?: number; max: number; onChange: (value: number) => void
}) {
  return <label className="field"><span>{label}</span>
    <input type="number" inputMode="numeric" min={min} max={max} required
      value={Number.isFinite(value) ? value : ''}
      onFocus={event => event.currentTarget.select()}
      onChange={event => onChange(event.currentTarget.valueAsNumber)} />
  </label>
}

function TargetFields({ value, onChange }: { value: Target; onChange: (target: Target) => void }) {
  return <>
    <div className="fields-three target-fields">
      <label className="field"><span>Measure</span>
        <select value={value.unit} onChange={event => onChange({ ...value, unit: event.target.value as Target['unit'] })}>
          <option value="reps">Repetitions</option><option value="seconds">Seconds</option>
        </select>
      </label>
      <NumberField label="Target" value={value.min} max={limits.target} onChange={min => {
        // Keep a single target in sync even when the field is temporarily empty.
        const max = Object.is(value.min, value.max) || value.max < min ? min : value.max
        onChange({ ...value, min, max })
      }} />
      <NumberField label="Upper target" value={value.max} min={Math.max(1, value.min || 1)} max={limits.target}
        onChange={max => onChange({ ...value, max })} />
    </div>
    <label className="check-field"><input type="checkbox" checked={value.perSide} onChange={event => onChange({ ...value, perSide: event.target.checked })} /> Track per side</label>
  </>
}

export function Library({ exercises, onSave }: { exercises: Exercise[]; onSave: (exercise: Exercise) => Promise<boolean> }) {
  const [creating, setCreating] = useState(false)
  const [working, setWorking] = useState(false)
  const [draft, setDraft] = useState<Exercise>(() => ({ id: newId(), name: '', equipment: '', pattern: 'Push', target: target(10), resistance: 'Bodyweight' }))
  const change = (values: Partial<Exercise>) => setDraft(current => ({ ...current, ...values }))
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = draft.name.trim()
    if (!name || working) return
    setWorking(true)
    const saved = await onSave({ ...draft, name, equipment: draft.equipment.trim(), resistance: draft.resistance.trim() })
    setWorking(false)
    if (saved) setCreating(false)
  }
  return <>
    <Title title="Exercise library" description="Find movements by pattern or equipment." action={
      <button className="button secondary" onClick={() => {
        setDraft({ id: newId(), name: '', equipment: '', pattern: 'Push', target: target(10), resistance: 'Bodyweight' })
        setCreating(true)
      }}><Icon name="plus" /> Custom exercise</button>
    } />
    <section className="panel padded"><ExerciseList exercises={exercises} /></section>
    <section className="panel padded equipment-panel">
      <h2>Equipment</h2>
      <dl className="equipment-list">{equipment.map(item => <div key={item.name}><dt>{item.name}</dt><dd>{item.options}</dd></div>)}</dl>
    </section>
    {creating && <Modal title="Custom exercise" onClose={() => setCreating(false)}>
      <form className="stack" onSubmit={save}>
        <label className="field"><span>Name</span><input required maxLength={80} value={draft.name} onChange={event => change({ name: event.target.value })} /></label>
        <div className="fields-two">
          <label className="field"><span>Pattern</span><select value={draft.pattern} onChange={event => change({ pattern: event.target.value as Exercise['pattern'] })}>
            {patterns.map(pattern => <option key={pattern}>{pattern}</option>)}
          </select></label>
          <label className="field"><span>Equipment</span><input maxLength={100} value={draft.equipment} onChange={event => change({ equipment: event.target.value })} /></label>
        </div>
        <TargetFields value={draft.target} onChange={target => change({ target })} />
        <ResistanceInput value={draft.resistance} onChange={resistance => change({ resistance })} />
        <button className="button primary" disabled={working || !draft.name.trim()}>Save exercise</button>
      </form>
    </Modal>}
  </>
}

export function Editor({ initial, isSaved, exercises, onBack, onSave, onStart, canStart }: {
  initial: Plan
  isSaved: boolean
  exercises: Exercise[]
  onBack: () => void
  onSave: (plan: Plan) => Promise<boolean>
  onStart: (plan: Plan) => void
  canStart: boolean
}) {
  const [plan, setPlan] = useState(() => structuredClone(initial))
  const [picker, setPicker] = useState<'add' | number | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const expanded = useRef<HTMLElement>(null)
  const focusSelection = useRef(false)

  const change = (changes: Partial<Plan>) => setPlan(current => ({ ...current, ...changes }))
  const changeMode = (mode: Plan['mode']) => setPlan(current => normalizePlan({ ...current, mode }))
  const showMovement = (id: string) => {
    focusSelection.current = true
    setOpen(id)
  }
  // Move focus as the picker closes. A later animation callback could steal
  // focus back from someone already typing into the newly visible fields.
  useLayoutEffect(() => {
    if (picker !== null || !focusSelection.current) return
    focusSelection.current = false
    expanded.current?.querySelector('button')?.focus({ preventScroll: true })
    expanded.current?.scrollIntoView({ block: 'start' })
  }, [open, picker])
  const movement = (index: number, changes: Partial<Movement>) => setPlan(current => ({
    ...current,
    movements: current.movements.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item),
  }))
  const reorder = (index: number, offset: number) => setPlan(current => {
    const next = [...current.movements]
    const [item] = next.splice(index, 1)
    next.splice(index + offset, 0, item)
    return { ...current, movements: next }
  })
  const choose = (exercise: Exercise) => {
    const replacement = assignMovement(exercise)
    if (picker === 'add') {
      change({ movements: [...plan.movements, replacement] })
      showMovement(replacement.id)
    } else if (picker !== null) {
      const original = plan.movements[picker]
      movement(picker, { ...replacement, id: original.id, sets: original.sets, restSeconds: original.restSeconds })
      showMovement(original.id)
    }
    setPicker(null)
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // Native submission cannot focus invalid controls in a collapsed movement.
    // Reveal the first error before asking the browser to explain it.
    const invalid = event.currentTarget.querySelector<HTMLInputElement>('input:invalid')
    if (invalid) {
      const id = invalid.closest<HTMLElement>('[data-movement]')?.dataset.movement
      if (id) setOpen(id)
      requestAnimationFrame(() => {
        invalid.scrollIntoView({ block: 'center' })
        invalid.focus({ preventScroll: true })
        invalid.reportValidity()
      })
      return
    }
    if (!plan.name.trim() || !plan.movements.length || saving) return
    const next = normalizePlan({ ...plan, name: plan.name.trim(), description: plan.description.trim() })
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    if (button?.value === 'start') { onStart(next); return }
    setSaving(true)
    await onSave(next)
    setSaving(false)
  }

  return <>
    <Back label="Back" onClick={onBack} />
    <Title title={isSaved ? 'Edit workout' : 'Build a workout'} description="Choose your movements and set the targets you want to follow." />
    <form className="stack editor-form" noValidate onSubmit={submit}>
      <section className="panel padded stack">
        <label className="field"><span>Workout name</span><input value={plan.name} required maxLength={80} onChange={event => change({ name: event.target.value })} /></label>
        <label className="field"><span>Notes for this workout <small>Optional</small></span><input value={plan.description} maxLength={240} onChange={event => change({ description: event.target.value })} /></label>
        <fieldset className="mode-picker">
          <legend>Training mode</legend>
          <div className="segmented">
            <label><input type="radio" name="mode" checked={plan.mode === 'circuit'} onChange={() => changeMode('circuit')} /><span>Circuit</span></label>
            <label><input type="radio" name="mode" checked={plan.mode === 'sets'} onChange={() => changeMode('sets')} /><span>Straight sets</span></label>
          </div>
        </fieldset>
        {plan.mode === 'circuit' ? <div className="fields-two">
          <NumberField label="Rounds" value={plan.rounds} max={limits.rounds} onChange={rounds => change({ rounds })} />
          <NumberField label="Rest between rounds (sec)" value={plan.roundRestSeconds} min={0} max={limits.restSeconds} onChange={roundRestSeconds => change({ roundRestSeconds })} />
        </div> : <p className="muted form-hint">Set the number of sets and rest time on each movement.</p>}
      </section>

      <div className="section-heading"><h2>Movements</h2><span className="muted">{plan.movements.length} configured</span></div>
      <div className="movement-editor">
        {plan.movements.map((item, index) => <section className="panel edit-movement" key={item.id}
          data-movement={item.id} ref={open === item.id ? expanded : null}>
          <button type="button" className="edit-movement-toggle" onClick={() => setOpen(open === item.id ? null : item.id)} aria-expanded={open === item.id}>
            <span className="sequence">{String(index + 1).padStart(2, '0')}</span>
            <span><strong>{item.name}</strong><small>
              {plan.mode === 'sets' && (Number.isFinite(item.sets) ? item.sets + (item.sets === 1 ? ' set · ' : ' sets · ') : 'Sets required · ')}
              {Number.isFinite(item.target.min) && Number.isFinite(item.target.max) ? targetLabel(item.target) : 'Target required'}
              {item.resistance && ' · ' + item.resistance}
            </small></span>
            <Icon name={open === item.id ? 'up' : 'down'} />
          </button>
          <div className="move-fields stack" hidden={open !== item.id}>
            <div className="movement-actions">
              <button type="button" className="button secondary" onClick={() => setPicker(index)}><Icon name="swap" /> Substitute</button>
              <div className="icon-group">
                <button type="button" className="icon-button" disabled={index === 0} aria-label={'Move ' + item.name + ' up'} onClick={() => reorder(index, -1)}><Icon name="up" /></button>
                <button type="button" className="icon-button" disabled={index === plan.movements.length - 1} aria-label={'Move ' + item.name + ' down'} onClick={() => reorder(index, 1)}><Icon name="down" /></button>
                <button type="button" className="icon-button" aria-label={'Remove ' + item.name} onClick={() => change({ movements: plan.movements.filter(move => move.id !== item.id) })}><Icon name="close" /></button>
              </div>
            </div>
            {plan.mode === 'sets' && <div className="fields-two">
              <NumberField label="Sets" value={item.sets} max={limits.sets} onChange={sets => movement(index, { sets })} />
              <NumberField label="Rest after set (sec)" value={item.restSeconds} min={0} max={limits.restSeconds} onChange={restSeconds => movement(index, { restSeconds })} />
            </div>}
            <TargetFields value={item.target} onChange={target => movement(index, { target })} />
            <ResistanceInput value={item.resistance} onChange={resistance => movement(index, { resistance })} />
          </div>
        </section>)}
      </div>
      <button type="button" className="button secondary add-movement" disabled={plan.movements.length >= limits.movements} onClick={() => setPicker('add')}><Icon name="plus" /> Add exercise</button>
      <div className="action-row editor-actions">
        <button className="button primary" disabled={!plan.movements.length || !plan.name.trim() || saving}>{isSaved ? 'Save changes' : 'Save workout'}</button>
        {canStart && <button className="button secondary" value="start" disabled={!plan.movements.length || !plan.name.trim() || saving}><Icon name="play" /> Start without saving</button>}
      </div>
    </form>
    {picker !== null && <Modal title={picker === 'add' ? 'Add exercise' : 'Substitute exercise'} onClose={() => setPicker(null)}>
      <ExerciseList exercises={exercises} select={choose} />
    </Modal>}
  </>
}
