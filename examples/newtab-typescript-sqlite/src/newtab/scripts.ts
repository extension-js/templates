import initSqlJs, {
  type Database,
  type SqlJsStatic
} from 'sql.js/dist/sql-wasm-browser.js'

console.log('[From the newtab override context] Hello regular page!')

const STORAGE_KEY = 'sqlite-notes-db'
const SCHEMA = `CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
)`

const noteForm = document.getElementById('noteForm') as HTMLFormElement | null
const noteInput = document.getElementById(
  'noteInput'
) as HTMLInputElement | null
const addButton = document.getElementById(
  'addButton'
) as HTMLButtonElement | null
const noteList = document.getElementById('noteList')
const statusText = document.getElementById('statusText')
const statusMeta = document.getElementById('statusMeta')

if (
  !noteForm ||
  !noteInput ||
  !addButton ||
  !noteList ||
  !statusText ||
  !statusMeta
) {
  throw new Error('Missing required UI elements')
}

interface NoteRow {
  id: number
  body: string
  createdAt: number
}

let database: Database | null = null
let persistQueue: Promise<void> = Promise.resolve()

const setStatus = (title: string, meta: string) => {
  statusText.textContent = title
  statusMeta.textContent = meta
}

const setBusy = (busy: boolean) => {
  addButton.disabled = busy
  noteInput.disabled = busy
  noteList.querySelectorAll('button').forEach((button) => {
    button.disabled = busy
  })
}

const requireDb = (): Database => {
  if (!database) {
    throw new Error('SQLite is not ready')
  }

  return database
}

const bytesToBase64 = (bytes: Uint8Array) => {
  let binary = ''
  const chunkSize = 0x8000

  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize)
    binary += String.fromCharCode(...chunk)
  }

  return btoa(binary)
}

const base64ToBytes = (value: string) => {
  const cleaned = value.trim()

  if (!cleaned) return new Uint8Array()

  const binary = atob(cleaned)
  const bytes = new Uint8Array(binary.length)

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }

  return bytes
}

const storageGet = (key: string) =>
  new Promise<Record<string, unknown>>((resolve, reject) => {
    let settled = false

    const succeed = (value: Record<string, unknown>) => {
      if (settled) return

      settled = true
      resolve(value)
    }

    const fail = (error: unknown) => {
      if (settled) return

      settled = true
      reject(error instanceof Error ? error : new Error(String(error)))
    }

    let returned: unknown

    try {
      returned = chrome.storage.local.get(key, (items) => {
        const message = chrome.runtime.lastError?.message

        if (message) {
          fail(new Error(message))

          return
        }

        succeed(items)
      })
    } catch (error) {
      fail(error)

      return
    }

    if (
      returned &&
      typeof (returned as Promise<Record<string, unknown>>).then === 'function'
    ) {
      void (returned as Promise<Record<string, unknown>>).then(succeed, fail)
    }
  })

const storageSet = (key: string, value: string) =>
  new Promise<void>((resolve, reject) => {
    let settled = false

    const succeed = () => {
      if (settled) return

      settled = true
      resolve()
    }

    const fail = (error: unknown) => {
      if (settled) return

      settled = true
      reject(error instanceof Error ? error : new Error(String(error)))
    }

    let returned: unknown

    try {
      returned = chrome.storage.local.set({[key]: value}, () => {
        const message = chrome.runtime.lastError?.message

        if (message) {
          fail(new Error(message))

          return
        }

        succeed()
      })
    } catch (error) {
      fail(error)

      return
    }

    if (returned && typeof (returned as Promise<void>).then === 'function') {
      void (returned as Promise<void>).then(succeed, fail)
    }
  })

const readNotes = (db: Database): NoteRow[] => {
  const rows = db.exec(
    'SELECT id, body, created_at FROM notes ORDER BY created_at DESC, id DESC'
  )

  if (rows.length === 0) return []

  return rows[0].values.map((row) => ({
    id: Number(row[0]),
    body: String(row[1] ?? ''),
    createdAt: Number(row[2])
  }))
}

const sqliteVersion = (db: Database) => {
  const rows = db.exec('SELECT sqlite_version()')
  const value = rows[0]?.values[0]?.[0]

  return typeof value === 'string' ? value : ''
}

const summary = (db: Database) => {
  const count = readNotes(db).length
  const notesLabel = count === 1 ? '1 note' : `${count} notes`

  return `SQLite ${sqliteVersion(db)} · ${notesLabel} saved in extension storage`
}

const persist = () => {
  const encoded = bytesToBase64(requireDb().export())
  const task = persistQueue.then(() => storageSet(STORAGE_KEY, encoded))

  persistQueue = task.then(
    () => undefined,
    () => undefined
  )

  return task
}

const renderNotes = () => {
  const notes = readNotes(requireDb())
  noteList.replaceChildren()

  if (notes.length === 0) {
    const empty = document.createElement('li')
    empty.className = 'note note--empty'
    empty.id = 'emptyState'
    empty.textContent = 'No notes yet.'
    noteList.append(empty)

    return
  }

  for (const note of notes) {
    const item = document.createElement('li')
    item.className = 'note'

    const body = document.createElement('p')
    body.className = 'note__body'
    body.textContent = note.body

    const meta = document.createElement('div')
    meta.className = 'note__meta'

    const time = document.createElement('time')
    time.dateTime = new Date(note.createdAt).toISOString()
    time.textContent = new Date(note.createdAt).toLocaleString()

    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'note__delete ghost'
    remove.dataset.id = String(note.id)
    remove.textContent = 'Delete'

    meta.append(time, remove)
    item.append(body, meta)
    noteList.append(item)
  }
}

const openDatabase = async (SQL: SqlJsStatic) => {
  const stored = await storageGet(STORAGE_KEY)
  const encoded = stored[STORAGE_KEY]

  if (typeof encoded === 'string' && encoded.length > 0) {
    try {
      const restored = new SQL.Database(base64ToBytes(encoded))
      restored.run(SCHEMA)

      return restored
    } catch (error) {
      console.error(error)
    }
  }

  const created = new SQL.Database()
  created.run(SCHEMA)

  return created
}

const submitNote = async () => {
  const text = noteInput.value.trim()

  if (!text) {
    setStatus('Empty note', 'Write something before adding it.')

    return
  }

  setBusy(true)

  try {
    const db = requireDb()
    db.run('INSERT INTO notes (body, created_at) VALUES (?, ?)', [
      text,
      Date.now()
    ])

    await persist()
    noteInput.value = ''
    renderNotes()
    setStatus('Saved', summary(db))
  } catch (error) {
    console.error(error)
    setStatus('Save failed', 'Check the console for details.')
  } finally {
    setBusy(false)
    noteInput.focus()
  }
}

const deleteNote = async (id: number) => {
  setBusy(true)

  try {
    const db = requireDb()
    db.run('DELETE FROM notes WHERE id = ?', [id])
    await persist()
    renderNotes()
    setStatus('Saved', summary(db))
  } catch (error) {
    console.error(error)
    setStatus('Save failed', 'Check the console for details.')
  } finally {
    setBusy(false)
  }
}

const boot = async () => {
  setBusy(true)

  try {
    setStatus('Loading SQLite…', 'Preparing the bundled database')
    // sql.js fetches its wasm by URL. The build copies that file into the
    // extension package, so this load stays on the extension origin.
    const SQL = await initSqlJs({
      locateFile: () => chrome.runtime.getURL('sql-wasm-browser.wasm')
    })
    database = await openDatabase(SQL)
    renderNotes()
    setStatus('Ready', summary(database))
  } catch (error) {
    console.error(error)
    setStatus('Failed to load', 'Check the console for details.')
  } finally {
    setBusy(false)
  }
}

noteForm.addEventListener('submit', (event) => {
  event.preventDefault()
  void submitNote()
})

noteList.addEventListener('click', (event) => {
  const target = event.target

  if (!(target instanceof HTMLElement)) return

  const button = target.closest('button')

  if (!(button instanceof HTMLButtonElement)) return
  if (!button.classList.contains('note__delete')) return

  const id = Number(button.dataset.id)

  if (!Number.isInteger(id) || id <= 0) return

  void deleteNote(id)
})

void boot()
