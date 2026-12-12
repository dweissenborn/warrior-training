import { validDraft } from './backup.ts'
import { emptyData, stepsFor, type DeviceData, type Draft, type Session } from './model.ts'

const databaseName = 'warrior-training:' + (new URL(import.meta.env.BASE_URL, document.baseURI).pathname)
const storeName = 'device'
let opened: Promise<IDBDatabase> | undefined

function openDatabase(): Promise<IDBDatabase> {
  if (opened) return opened
  opened = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => {
      const database = request.result
      // Browsers can close an idle connection while the app is suspended.
      // Reopen on the next read or edit instead of reusing a closed handle.
      database.onclose = () => { opened = undefined }
      database.onversionchange = () => {
        database.close()
        opened = undefined
      }
      resolve(database)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => {
    opened = undefined
    throw error
  })
  return opened
}

export type Update = (data: DeviceData) => DeviceData

// Read and update in one transaction so simultaneous tabs cannot overwrite a newer workout.
async function transact(update?: Update): Promise<DeviceData> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = update
      ? database.transaction(storeName, 'readwrite', { durability: 'strict' })
      : database.transaction(storeName, 'readonly')
    const store = transaction.objectStore(storeName)
    const read = store.get('state')
    let result: DeviceData
    let failure: unknown

    read.onsuccess = () => {
      try {
        const current = (read.result as DeviceData | undefined) ?? emptyData()
        result = update ? update(current) : current
        if (result !== current) store.put(result, 'state')
      } catch (error) {
        failure = error
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(result)
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Storage transaction stopped.'))
  })
}

// An app can be closed between an input event and IndexedDB's commit. Journal
// just the unfinished fields synchronously. Older transactions must never clear
// a newer edit, including edits made in another browser window.
const pendingKey = databaseName + ':pending-draft'
function clearPending(value: string) {
  try {
    if (localStorage.getItem(pendingKey) === value) localStorage.removeItem(pendingKey)
  } catch { /* IndexedDB remains usable when local storage is disabled. */ }
}

export async function saveDraft(session: Session, draft: Draft, commit: () => Promise<boolean>) {
  const entry = JSON.stringify({ sessionId: session.id, step: session.results.length, draft, revision: crypto.randomUUID() })
  try { localStorage.setItem(pendingKey, entry) } catch { /* Fall back to IndexedDB. */ }
  const saved = await commit()
  if (saved) clearPending(entry)
  return saved
}

export async function openData() {
  let entry: string | null
  try { entry = localStorage.getItem(pendingKey) } catch { return transact() }
  if (!entry) return transact()
  const data = await transact(current => {
    const session = current.active
    if (!session) return current
    try {
      if (localStorage.getItem(pendingKey) !== entry) return current
      const pending = JSON.parse(entry)
      if (pending?.sessionId === session.id && pending.step === session.results.length
        && pending.step < stepsFor(session.plan).length && validDraft(pending.draft)) {
        return { ...current, active: { ...session, draft: pending.draft } }
      }
    } catch { /* Ignore an unreadable or incomplete journal entry. */ }
    return current
  })
  clearPending(entry)
  return data
}

export const readData = () => transact()
export const updateData = (update: Update) => transact(update)
export const changeChannel = () => typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(databaseName)
