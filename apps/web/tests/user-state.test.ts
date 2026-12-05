import { describe, expect, it } from 'vitest'
import { NO_PRODUCT, type Threat } from '@watchdog-sec/core'
import { KEY, load } from '../src/scripts/state'
import { createUserState } from '../src/scripts/user-state'

/** The browser's Storage, in memory. */
class MemoryStorage implements Storage {
  private m = new Map<string, string>()
  get length() {
    return this.m.size
  }
  clear() {
    this.m.clear()
  }
  getItem(k: string) {
    return this.m.get(k) ?? null
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null
  }
  removeItem(k: string) {
    this.m.delete(k)
  }
  setItem(k: string, v: string) {
    this.m.set(k, v)
  }
}

function setup(saved?: object) {
  const storage = new MemoryStorage()
  if (saved) storage.setItem(KEY, JSON.stringify(saved))
  let changes = 0
  const us = createUserState(storage, () => changes++)
  return { us, storage, changes: () => changes, saved: () => load(storage) }
}

describe('a change to the user state', () => {
  it('is saved and drawn', () => {
    const { us, changes, saved } = setup()
    us.update({ stack: ['log4j'] })
    expect(us.current.stack).toEqual(['log4j'])
    expect(saved().stack).toEqual(['log4j'])
    expect(changes()).toBe(1)
  })

  it('is saved but not drawn when quiet, so a text box keeps its focus', () => {
    const { us, changes, saved } = setup()
    us.update({ repo: 'acme/app' }, { quiet: true })
    expect(saved().repo).toBe('acme/app')
    expect(changes()).toBe(0)
  })
})

const threat = (id: string, exploited = false): Threat => ({
  id,
  title: `Threat ${id}`,
  summary: '',
  cvss: 9.8,
  severity: 'critical',
  published: '2026-11-26',
  product: NO_PRODUCT,
  exploited,
  category: 'os',
  threat: 'bug',
  eco: null,
  pkg: NO_PRODUCT,
  affected: null,
  fixed: null,
  kevAction: null,
})
const THREATS = [threat('CVE-1', true), threat('CVE-2'), threat('CVE-3')]

describe('the Threats arriving', () => {
  it('starts a first visit with only the Exploited ones unseen, without drawing', () => {
    const { us, changes, saved } = setup()
    us.threatsArrived(THREATS)
    expect(saved()).toMatchObject({ seen: ['CVE-2', 'CVE-3'], seenExploited: [] })
    expect(changes()).toBe(0)
  })

  it("leaves a returning user's seen as it was", () => {
    const { us, saved } = setup({ seen: ['CVE-1'], seenExploited: ['CVE-1'], stack: [] })
    us.threatsArrived(THREATS)
    expect(saved()).toMatchObject({ seen: ['CVE-1'], seenExploited: ['CVE-1'] })
  })

  it('settles a first visit only once', () => {
    const { us, saved } = setup()
    us.threatsArrived(THREATS)
    us.update({ seen: [] })
    us.threatsArrived(THREATS)
    expect(saved().seen).toEqual([])
  })
})

describe('an undoable change', () => {
  const imported = { seen: ['CVE-1', 'CVE-2', 'CVE-3'], seenExploited: ['CVE-1'], stack: ['nginx'] }

  it('can be undone, putting back what was there and drawing it', () => {
    const { us, changes, saved } = setup({ seen: [], seenExploited: [], stack: ['xz'] })
    us.updateUndoable(imported)
    expect(us.canUndo).toBe(true)
    us.undo()
    expect(us.canUndo).toBe(false)
    expect(saved().stack).toEqual(['xz'])
    expect(changes()).toBe(2)
  })

  it('stops being undoable after any other change', () => {
    const { us } = setup()
    us.updateUndoable(imported)
    us.update({ theme: 'dark' }, { quiet: true })
    expect(us.canUndo).toBe(false)
  })

  it('stops being undoable when its toast goes', () => {
    const { us } = setup()
    us.updateUndoable(imported)
    us.forgetUndo()
    expect(us.canUndo).toBe(false)
  })

  it("keeps an imported seen over a first visit's when the Threats arrive after", () => {
    const { us, saved } = setup()
    us.updateUndoable(imported)
    us.threatsArrived(THREATS)
    expect(saved().seen).toEqual(imported.seen)
    expect(us.canUndo).toBe(true)
  })

  it('undone before the Threats arrive, still leaves a first visit Inbox', () => {
    const { us, saved } = setup()
    us.updateUndoable(imported)
    us.undo()
    us.threatsArrived(THREATS)
    expect(saved()).toMatchObject({ seen: ['CVE-2', 'CVE-3'], seenExploited: [] })
  })

  it('undone after the Threats arrived, settles the first visit it puts back', () => {
    const { us, saved } = setup()
    us.updateUndoable(imported)
    us.threatsArrived(THREATS)
    us.undo()
    expect(saved()).toMatchObject({ seen: ['CVE-2', 'CVE-3'], seenExploited: [] })
  })

  it('undone on a first visit before the Threats arrive, leaves nothing saved, so a reload is still one', () => {
    const { us, storage } = setup()
    us.updateUndoable(imported)
    us.undo()
    expect(storage.getItem(KEY)).toBeNull()
  })

  it('is settled against the Threats already here', () => {
    const { us } = setup({ seen: [], seenExploited: [], stack: [] })
    us.threatsArrived(THREATS)
    us.updateUndoable({ seen: ['CVE-1'], seenExploited: null })
    expect(us.current.seenExploited).toEqual(['CVE-1'])
    expect(us.canUndo).toBe(true)
  })
})

describe('erasing everything', () => {
  it('starts a first visit afresh, settled at once when the Threats are here', () => {
    const { us, changes, saved } = setup({ seen: [], seenExploited: [], stack: ['xz'] })
    us.threatsArrived(THREATS)
    us.reset()
    expect(saved()).toMatchObject({ stack: [], seen: ['CVE-2', 'CVE-3'], seenExploited: [] })
    expect(changes()).toBe(1)
  })

  it('leaves nothing saved when the Threats are not here yet', () => {
    const { us, storage } = setup({ seen: [], stack: ['xz'] })
    us.reset()
    expect(storage.getItem(KEY)).toBeNull()
    expect(us.current.stack).toEqual([])
  })
})

describe('another tab saving', () => {
  it("takes that tab's state and draws it", () => {
    const { us, storage, changes } = setup({ seen: [], seenExploited: [], stack: ['xz'] })
    storage.setItem(KEY, JSON.stringify({ seen: [], seenExploited: [], stack: ['nginx'] }))
    us.reloadFromStorage()
    expect(us.current.stack).toEqual(['nginx'])
    expect(changes()).toBe(1)
  })

  it('starts a first visit when storage was emptied', () => {
    const { us, storage, saved } = setup({ seen: [], seenExploited: [], stack: ['xz'] })
    us.threatsArrived(THREATS)
    storage.clear()
    us.reloadFromStorage()
    expect(saved()).toMatchObject({ stack: [], seen: ['CVE-2', 'CVE-3'] })
  })

  it('drops a pending Undo, which would roll back what that tab saved', () => {
    const { us } = setup()
    us.updateUndoable({ stack: ['xz'] })
    us.reloadFromStorage()
    expect(us.canUndo).toBe(false)
  })
})
