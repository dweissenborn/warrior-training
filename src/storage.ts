import { emptyData, type DeviceData } from './model.ts'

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
    const transaction = database.transaction(storeName, update ? 'readwrite' : 'readonly')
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

export const readData = () => transact()
export const updateData = (update: Update) => transact(update)
export const changeChannel = () => typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(databaseName)
