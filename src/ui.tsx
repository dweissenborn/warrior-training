import { type ReactNode, useEffect, useId, useRef } from 'react'
import { Icon, type IconName } from './icons.tsx'
import { resistanceOptions } from './catalog.ts'
import { limits, type Plan } from './model.ts'

export function Title({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="page-title">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {action}
  </div>
}

export function Back({ label, onClick }: { label: string; onClick: () => void }) {
  return <button className="button text-button back-button" onClick={onClick}><Icon name="back" /> {label}</button>
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="dialog-heading">
      <h2 id={titleId}>{title}</h2>
      <button className="icon-button" aria-label="Close dialog" onClick={onClose}><Icon name="close" /></button>
    </div>
    {children}
  </dialog>
}

export function ResistanceInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const listId = useId()
  return <label className="field">
    <span>Resistance</span>
    <input type="text" list={listId} value={value} maxLength={limits.resistance} onChange={event => onChange(event.target.value)} placeholder="Bodyweight, 50 lb KB, etc." />
    <datalist id={listId}>{resistanceOptions.map(option => <option key={option} value={option} />)}</datalist>
  </label>
}

export function planIcon(plan: Plan): IconName {
  if (plan.mode === 'circuit') return plan.focus === 'Power' ? 'bolt' : 'flame'
  if (plan.focus === 'Core & grip') return 'layers'
  if (plan.focus === 'Accessories') return 'plus'
  return 'dumbbell'
}

export function PlanCard({ plan, onOpen }: { plan: Plan; onOpen: () => void }) {
  return <button className="plan-card" onClick={onOpen}>
    <span className={'plan-icon plan-icon--' + planIcon(plan)}><Icon name={planIcon(plan)} /></span>
    <span className="plan-card-copy">
      <span className="plan-card-name">{plan.name}</span>
      <span className="plan-meta">{plan.focus} <span aria-hidden="true">·</span> {plan.mode === 'circuit' ? plan.rounds + ' rounds' : plan.movements.length + ' movements'}</span>
    </span>
    <Icon name="more" className="plan-arrow" />
  </button>
}

export function fullDate(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)
}

export function shortDate(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(timestamp)
}

export function elapsedLabel(start: number, end: number) {
  const minutes = Math.floor(Math.max(0, end - start) / 60000)
  if (!minutes) return '<1 min'
  if (minutes < 60) return minutes + ' min'
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return hours + ' hr' + (remainder ? ' ' + remainder + ' min' : '')
}
