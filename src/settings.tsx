import { useRef, useState } from 'react'
import { maxBackupBytes, parseBackup, serializeBackup } from './backup.ts'
import { Icon } from './icons.tsx'
import type { DeviceData } from './model.ts'
import { Modal, Title } from './ui.tsx'

export type OfflineStatus = 'preparing' | 'ready' | 'unavailable'
export type InstallPrompt = Event & {
  prompt: () => Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function Settings({ data, offline, install, onImport }: {
  data: DeviceData
  offline: OfflineStatus
  install: (() => Promise<void>) | null
  onImport: (data: DeviceData, replace: boolean) => Promise<boolean>
}) {
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<DeviceData | null>(null)
  const [replace, setReplace] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  const read = async (file: File) => {
    setMessage(null)
    try {
      if (file.size > maxBackupBytes) throw new Error('Choose a backup file smaller than 25 MB.')
      setPending(parseBackup(await file.text()))
      setReplace(false)
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Could not read this file.', error: true })
    }
  }

  const download = () => {
    const url = URL.createObjectURL(new Blob([serializeBackup(data)], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    const now = new Date()
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(value => String(value).padStart(2, '0')).join('-')
    anchor.download = 'warrior-training-' + date + '.json'
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <>
    <Title title="Settings" description="Installation, offline access, and your local data." />
    <div className="settings-grid">
      <section className="panel padded stack">
        <span className="plan-icon plan-icon--bolt"><Icon name="phone" /></span>
        <h2>Install Warrior Training</h2>
        <p className="muted"><strong>On iPhone</strong>, open in Safari. Tap Share, choose Add to Home Screen, enable Open as Web App if shown, and tap Add.</p>
        <p className="muted"><strong>On Android</strong>, open the Chrome menu and choose Install and create shortcut, then Install. Some versions show Install app or Add to Home screen.</p>
        {install && <button className="button primary" onClick={() => { void install() }}><Icon name="download" /> Install app</button>}
        <p className="settings-status"><span className={'status-dot' + (offline === 'ready' ? ' ready' : '')} />{offline === 'ready' ? 'Ready for offline use' : offline === 'preparing' ? 'Preparing offline access' : 'Offline access unavailable in this browser'}</p>
      </section>

      <section className="panel padded stack">
        <span className="plan-icon"><Icon name="shield" /></span>
        <h2>Backup and restore</h2>
        <p className="muted">No login required. Workout history, custom workouts, exercises and unfinished sessions stay in this browser. Export a JSON backup before clearing site data or switching phones.</p>
        <div className="action-row">
          <button className="button primary" onClick={download}><Icon name="download" /> Export JSON</button>
          <button className="button secondary" onClick={() => input.current?.click()}><Icon name="upload" /> Import JSON</button>
          <input ref={input} type="file" accept=".json,application/json" aria-label="Workout backup file" hidden onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void read(file)
          }} />
        </div>
        {message && <p className={message.error ? 'status-message error' : 'status-message'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      </section>
    </div>
    {pending && <Modal title="Import workout backup" onClose={() => { if (!busy) setPending(null) }}>
      <p className="muted">{pending.history.length} workouts in history · {pending.plans.length} custom workouts · {pending.exercises.length} custom exercises{pending.active ? ' · 1 unfinished workout' : ''}</p>
      <fieldset className="import-options">
        <legend>Import method</legend>
        <label><input type="radio" checked={!replace} onChange={() => setReplace(false)} name="import-mode" /> <span><strong>Merge</strong><small>Keep this device’s records when a backup contains the same entries, and keep its unfinished workout.</small></span></label>
        <label><input type="radio" checked={replace} onChange={() => setReplace(true)} name="import-mode" /> <span><strong>Replace</strong><small>Replace all workout data on this device with this backup.</small></span></label>
      </fieldset>
      <div className="action-row">
        <button className="button secondary" disabled={busy} onClick={() => setPending(null)}>Cancel</button>
        <button className={'button ' + (replace ? 'danger-button' : 'primary')} disabled={busy} onClick={async () => {
          setBusy(true)
          const success = await onImport(pending, replace)
          setBusy(false)
          if (success) {
            setPending(null)
            setMessage({ text: 'Backup imported.', error: false })
          }
        }}>{replace ? 'Replace device data' : 'Merge backup'}</button>
      </div>
    </Modal>}
  </>
}
