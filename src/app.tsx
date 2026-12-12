import { useEffect, useRef, useState } from 'react'
import { mergeBackup } from './backup.ts'
import { catalog, templates } from './catalog.ts'
import { Editor, Library } from './editor.tsx'
import { Icon, type IconName } from './icons.tsx'
import {
  finishSession, logStep, newId, reviseRest, startSession, stepsFor, targetLabel, undoStep,
  type DeviceData, type Plan, type Session,
} from './model.ts'
import { History, SessionScreen } from './session.tsx'
import { Settings, type InstallPrompt, type OfflineStatus } from './settings.tsx'
import { changeChannel, openData, readData, saveDraft, updateData, type Update } from './storage.ts'
import { Back, PlanCard, Title, shortDate } from './ui.tsx'

type Tab = 'train' | 'plans' | 'history' | 'settings'
type Screen = { kind: Tab | 'library' | 'session' } | { kind: 'detail'; plan: Plan } | { kind: 'editor'; plan: Plan; saved: boolean }

const tabs: Array<{ id: Tab; title: string; icon: IconName }> = [
  { id: 'train', title: 'Train', icon: 'train' },
  { id: 'plans', title: 'Workouts', icon: 'grid' },
  { id: 'history', title: 'History', icon: 'history' },
  { id: 'settings', title: 'Settings', icon: 'settings' },
]

const featured = templates[0]

function planSummary(plan: Plan): string {
  const movements = plan.movements.length + (plan.movements.length === 1 ? ' movement' : ' movements')
  return movements + ' · ' + (plan.mode === 'circuit' ? plan.rounds + ' rounds' : stepsFor(plan).length + ' sets')
}

function WorkoutDetail({ plan, active, busy, onBack, onStart, onResume, onEdit }: {
  plan: Plan; active: Session | null; busy: boolean
  onBack: () => void; onStart: () => void; onResume: () => void; onEdit: () => void
}) {
  return <>
    <Back label="Workouts" onClick={onBack} />
    <Title title={plan.name} description={plan.description} />
    <div className="detail-meta">
      <span className="small-label">{plan.mode === 'circuit' ? 'Circuit' : 'Straight sets'}</span>
      <span>{planSummary(plan)}{plan.mode === 'circuit' && ' · ' + plan.roundRestSeconds + ' sec between rounds'}</span>
    </div>
    <div className="action-row detail-actions">
      <button className="button primary" onClick={active ? onResume : onStart} disabled={busy}><Icon name="play" /> {active ? 'Resume current workout' : 'Start workout'}</button>
      <button className="button secondary" onClick={onEdit}><Icon name="settings" /> Customize</button>
    </div>
    <section className="panel padded">
      <h2>Movements</h2>
      <ol className="logged-list plan-movements">
        {plan.movements.map((movement, index) => <li key={movement.id}>
          <span className="sequence">{String(index + 1).padStart(2, '0')}</span>
          <span><strong>{movement.name}</strong><small>{movement.resistance || movement.equipment}</small></span>
          <span>{plan.mode === 'sets' && movement.sets + ' × '}{targetLabel(movement.target)}
            {plan.mode === 'sets' && <small>{movement.restSeconds} sec rest</small>}
          </span>
        </li>)}
      </ol>
    </section>
  </>
}

function TrainingHome({ data, busy, onStart, onResume, onDetail, onWorkouts }: {
  data: DeviceData; busy: boolean
  onStart: () => void; onResume: () => void; onDetail: (plan: Plan) => void; onWorkouts: () => void
}) {
  const active = data.active
  const recent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format()
  const logged = active?.results.filter(result => result.status === 'done').length ?? 0
  const current = active && stepsFor(active.plan)[active.results.length]
  const last = data.history.reduce<Session | undefined>((latest, item) =>
    (item.endedAt ?? 0) > (latest?.endedAt ?? 0) ? item : latest, undefined)

  return <>
    <div className="home-heading">
      <h1>Training</h1>
      <p className="date">{recent}</p>
    </div>
    <section className="hero" aria-labelledby="featured-title">
      <div className="hero-content">
        <p className="hero-kicker eyebrow"><Icon name={active ? 'train' : 'flame'} />{active ? 'Workout in progress' : 'Full-body circuit'}</p>
        <h2 id="featured-title">{active ? active.plan.name : featured.name}</h2>
        <div className="hero-meta">
          {active ? <>
            <span><Icon name="check" /> {logged} sets logged</span>
            <span><Icon name="layers" /> {active.results.length} / {stepsFor(active.plan).length} steps</span>
          </> : <>
            <span><Icon name="dumbbell" /> {featured.movements.length} movements</span>
            <span><Icon name="layers" /> {featured.rounds} rounds</span>
            <span><Icon name="clock" /> {featured.roundRestSeconds}s rest</span>
          </>}
        </div>
        {active && <p className="resume-next">{current ? 'Next · ' + current.movement.name : 'Ready to review'}</p>}
        <div className="action-row">
          <button className="button primary" disabled={busy} onClick={active ? onResume : onStart}><Icon name="play" /> {active ? 'Resume workout' : 'Start workout'}</button>
          {!active && <button className="button secondary" onClick={() => onDetail(featured)}>View workout</button>}
        </div>
      </div>
    </section>

    {!active && last && <button className="panel recent-workout" onClick={() => onDetail(last.plan)}>
      <span className="plan-icon"><Icon name="history" /></span>
      <span><small>Repeat last workout · {shortDate(last.endedAt ?? last.startedAt)}</small><strong>{last.plan.name}</strong></span><Icon name="more" className="plan-arrow" />
    </button>}
    {data.plans.length > 0 && <section className="home-plans" aria-labelledby="custom-title">
      <div className="section-heading"><h2 id="custom-title">My workouts</h2></div>
      <div className="plan-grid">{data.plans.slice(-3).reverse().map(plan => <PlanCard key={plan.id} plan={plan} onOpen={() => onDetail(plan)} />)}</div>
    </section>}
    <section className="home-plans" aria-labelledby="templates-title">
      <div className="section-heading">
        <h2 id="templates-title">Workout templates</h2>
        <button className="button text-button accent" onClick={onWorkouts}>View all <Icon name="arrow" /></button>
      </div>
      <div className="plan-grid">{templates.slice(1).map(plan => <PlanCard key={plan.id} plan={plan} onOpen={() => onDetail(plan)} />)}</div>
    </section>
  </>
}

function Workouts({ data, onOpen, onNew, onLibrary }: {
  data: DeviceData
  onOpen: (plan: Plan) => void
  onNew: () => void
  onLibrary: () => void
}) {
  return <>
    <Title title="Workouts" description="Choose a template or build a workout from your exercise library." action={<button className="button primary" onClick={onNew}><Icon name="plus" /> New workout</button>} />
    <div className="section-heading">
      <h2>Templates</h2><button className="button text-button accent" onClick={onLibrary}><Icon name="dumbbell" /> Exercise library</button>
    </div>
    <div className="plan-grid">{templates.map(plan => <PlanCard key={plan.id} plan={plan} onOpen={() => onOpen(plan)} />)}</div>
    <section className="saved-plans" aria-labelledby="saved-heading">
      <div className="section-heading"><h2 id="saved-heading">My workouts</h2></div>
      {data.plans.length ? <div className="plan-grid">{data.plans.map(plan => <PlanCard key={plan.id} plan={plan} onOpen={() => onOpen(plan)} />)}</div> :
        <p className="panel padded muted">Workouts you build or customize appear here.</p>}
    </section>
  </>
}

export function App() {
  const [data, setData] = useState<DeviceData | null>(null)
  const [screen, setScreen] = useState<Screen>({ kind: 'train' })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [offline, setOffline] = useState<OfflineStatus>('preparing')
  const [online, setOnline] = useState(navigator.onLine)
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  const channel = useRef<BroadcastChannel | null>(null)
  const changing = useRef(false)

  useEffect(() => {
    let mounted = true
    channel.current = changeChannel()
    const sync = (result: Promise<DeviceData>) => void result.then(next => { if (mounted) setData(next) }, () => {
      if (mounted) setMessage({ text: 'Unable to open workout storage. Allow site data and reload to continue.', error: true })
    })
    const read = () => sync(readData())
    if (channel.current) channel.current.onmessage = read
    const syncOnline = () => setOnline(navigator.onLine)
    const showInstall = (event: Event) => {
      event.preventDefault()
      setPrompt(event as InstallPrompt)
    }
    const installed = () => setPrompt(null)
    window.addEventListener('focus', read)
    window.addEventListener('online', syncOnline)
    window.addEventListener('offline', syncOnline)
    window.addEventListener('beforeinstallprompt', showInstall)
    window.addEventListener('appinstalled', installed)
    sync(openData())
    return () => {
      mounted = false
      channel.current?.close()
      window.removeEventListener('focus', read)
      window.removeEventListener('online', syncOnline)
      window.removeEventListener('offline', syncOnline)
      window.removeEventListener('beforeinstallprompt', showInstall)
      window.removeEventListener('appinstalled', installed)
    }
  }, [])

  useEffect(() => {
    if (!('serviceWorker' in navigator) || import.meta.env.DEV) {
      setOffline('unavailable')
      return
    }
    const worker = new URL('./sw.js', document.baseURI)
    let mounted = true
    void navigator.serviceWorker.register(worker, { updateViaCache: 'none' })
      .then(registration => {
        if (registration.active && mounted) setOffline('ready')
        return navigator.serviceWorker.ready
      })
      .then(() => { if (mounted) setOffline('ready') }, () => { if (mounted) setOffline('unavailable') })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [screen])

  const go = (kind: Tab | 'library' | 'session') => setScreen({ kind })
  const detail = (plan: Plan) => setScreen({ kind: 'detail', plan })

  const write = async (update: Update, background = false): Promise<boolean> => {
    if (!background) {
      if (changing.current) return false
      changing.current = true
      setBusy(true)
    }
    try {
      const next = await updateData(update)
      setData(next)
      channel.current?.postMessage('updated')
      return true
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Could not save to this device. Check your browser storage.', error: true })
      return false
    } finally {
      if (!background) {
        changing.current = false
        setBusy(false)
      }
    }
  }

  const start = async (plan: Plan) => {
    if (await write(current => current.active ? current : { ...current, active: startSession(plan) })) go('session')
  }

  const edit = (plan: Plan) => {
    const saved = Boolean(data?.plans.some(item => item.id === plan.id && JSON.stringify(item) === JSON.stringify(plan)))
    const copy = saved ? plan : { ...plan, id: newId() }
    setScreen({ kind: 'editor', plan: copy, saved })
  }

  const newPlan = () => setScreen({
    kind: 'editor', saved: false,
    plan: { id: newId(), name: '', focus: 'Custom', description: '', movements: [], mode: 'sets', rounds: 3, roundRestSeconds: 90 },
  })

  const savePlan = async (plan: Plan) => {
    const saved = await write(current => {
      const exists = current.plans.some(item => item.id === plan.id)
      return { ...current, plans: exists ? current.plans.map(item => item.id === plan.id ? plan : item) : [...current.plans, plan] }
    })
    if (saved) detail(plan)
    return saved
  }

  const active = data?.active
  const changeSession = (change: (current: Session) => Session, background = false) => write(current => {
    const session = current.active
    if (!session || session.id !== active?.id || session.results.length !== active.results.length) {
      if (background) return current
      throw new Error('The workout changed in another tab. Review the updated session and try again.')
    }
    return { ...current, active: change(session) }
  }, background)

  const finishOrDiscard = async (action: 'finish' | 'discard') => {
    if (await write(current => {
      if (!current.active || current.active.id !== active?.id || current.active.results.length !== active.results.length) {
        throw new Error('The workout changed in another tab. Review the updated session and try again.')
      }
      return action === 'finish' ? finishSession(current) : { ...current, active: null }
    })) go(action === 'finish' ? 'history' : 'train')
  }

  const tab = screen.kind === 'detail' || screen.kind === 'editor' || screen.kind === 'library' ? 'plans' : screen.kind === 'session' ? 'train' : screen.kind
  let content

  if (!data) {
    content = <section className="panel padded"><h1>Warrior Training</h1><p className="muted" role="status">{message?.error ? 'Workout storage is unavailable.' : 'Opening your workout data…'}</p>{message?.error && <button className="button primary" onClick={() => window.location.reload()}>Retry</button>}</section>
  } else {
    switch (screen.kind) {
      case 'plans':
        content = <Workouts data={data} onOpen={detail} onNew={newPlan} onLibrary={() => go('library')} />
        break
      case 'detail':
        content = <WorkoutDetail plan={screen.plan} active={data.active} busy={busy} onBack={() => go('plans')} onStart={() => { void start(screen.plan) }} onResume={() => go('session')} onEdit={() => edit(screen.plan)} />
        break
      case 'editor':
        content = <Editor key={screen.plan.id} initial={screen.plan} isSaved={screen.saved} exercises={[...catalog, ...data.exercises]} onBack={() => go('plans')}
          onSave={savePlan} canStart={!active} onStart={plan => { void start(plan) }} />
        break
      case 'library':
        content = <><Back label="Workouts" onClick={() => go('plans')} /><Library exercises={[...catalog, ...data.exercises]} onSave={exercise => write(current => ({ ...current, exercises: [...current.exercises, exercise] }))} /></>
        break
      case 'session':
        if (active) {
          content = <SessionScreen key={active.id} session={active} history={data.history} busy={busy} onBack={() => go('train')}
            onDraft={draft => saveDraft(active, draft, () => changeSession(current => ({ ...current, draft }), true))}
            onLog={result => { void changeSession(current => {
              if (result.status === 'done' && current.draft && (result.amount !== current.draft.amount || result.resistance !== current.draft.resistance.trim())) {
                throw new Error('This set changed in another window. Check the values before logging it again.')
              }
              return logStep(current, result)
            }) }}
            onRest={action => { void changeSession(current => ({ ...current, rest: current.rest && action !== 'skip' ? reviseRest(current.rest, action) : null })) }}
            onAction={action => {
              if (action === 'undo') void changeSession(undoStep)
              else void finishOrDiscard(action)
            }} />
          break
        }
        // Another tab may have finished the active session.
        content = <TrainingHome data={data} busy={busy} onStart={() => { void start(featured) }} onResume={() => go('session')} onDetail={detail} onWorkouts={() => go('plans')} />
        break
      case 'history':
        content = <History history={data.history} onTrain={() => go('train')} />
        break
      case 'settings':
        content = <Settings data={data} offline={offline} install={prompt ? async () => {
          await prompt.prompt()
          await prompt.userChoice
          setPrompt(null)
        } : null}
          onImport={(incoming, replace) => write(current => replace ? incoming : mergeBackup(current, incoming))} />
        break
      case 'train':
        content = <TrainingHome data={data} busy={busy} onStart={() => { void start(featured) }} onResume={() => go('session')} onDetail={detail} onWorkouts={() => go('plans')} />
        break
    }
  }

  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="topbar">
      <div className="frame topbar-inner">
        <button className="brand" aria-label="Warrior Training home" onClick={() => go('train')}><span className="brand-mark"><Icon name="logo" /></span><span>Warrior <b>Training</b></span></button>
        <nav className="main-nav" aria-label="Main navigation">
          {tabs.map(item => <button key={item.id} onClick={() => go(item.id)} aria-current={tab === item.id ? 'page' : undefined}><Icon name={item.icon} /><span>{item.title}</span></button>)}
        </nav>
        <span className="top-status" title={online ? (offline === 'ready' ? 'Available without internet' : 'Connected') : 'You are offline'}><span className={'status-dot' + (offline === 'ready' ? ' ready' : '')} />{online ? (offline === 'ready' ? 'Offline ready' : 'Online') : 'Offline'}</span>
      </div>
    </header>
    <main id="main" className={'frame main-content' + (screen.kind === 'session' || screen.kind === 'editor' ? ' narrow' : '')}>
      {message && <div className={'banner' + (message.error ? ' error' : '')} role={message.error ? 'alert' : 'status'}>
        <span>{message.text}</span><button className="icon-button" onClick={() => setMessage(null)} aria-label="Dismiss message"><Icon name="close" /></button>
      </div>}
      {content}
    </main>
  </>
}
