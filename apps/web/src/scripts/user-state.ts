import type { Threat } from '@watchdog-sec/core'
import { defaults, firstSeen, KEY, load, migrateSeen, type Persisted, save } from './state'

export interface UserState {
  /** The user's state now. */
  readonly current: Persisted
  /**
   * Saves the change and calls `onChange`, unless quiet: a text box being typed in keeps its focus.
   * Drops a pending Undo. A change that sets `seen` ends a first visit: its `seen` wins.
   */
  update(patch: Partial<Persisted>, opts?: { quiet?: true }): void
  /** Saves the change, settled against the Threats already here, and keeps an Undo of it. */
  updateUndoable(patch: Partial<Persisted>): void
  /** Whether an Undo is pending. */
  readonly canUndo: boolean
  /** Restores everything from before the undoable change, a first visit included. */
  undo(): void
  /** The Undo's toast went: the change stays. */
  forgetUndo(): void
  /** Erases everything: a first visit afresh. Not undoable: the caller asks first. */
  reset(): void
  /** Another tab saved, or storage was emptied: takes what is in storage now. */
  reloadFromStorage(): void
  /**
   * The Threats arrived: starts a first visit's Inbox, or migrates `seen` saved by an older version.
   * Saves without calling `onChange`: the caller is drawing the new data anyway.
   */
  threatsArrived(items: Threat[]): void
}

/** The user's state in `storage`; `onChange` draws it after every change. */
export function createUserState(storage: Storage, onChange: () => void): UserState {
  /** No saved state: the first Threats to arrive start the Inbox (see `firstSeen`). */
  let firstVisit = !storage.getItem(KEY)
  let p = load(storage)
  let threats: Threat[] = []
  /** What an Undo puts back; `saved` is false when storage held no state, as on a first visit. */
  let undo: { p: Persisted; firstVisit: boolean; saved: boolean } | null = null

  /** `next` with the Inbox settled against the known Threats. */
  function settled(next: Persisted): Persisted {
    if (!threats.length) return next
    if (firstVisit) {
      firstVisit = false
      return { ...next, ...firstSeen(threats) }
    }
    return migrateSeen(next, threats)
  }

  /** Settles the Inbox against the known Threats, saving when that changed anything. */
  function settle(): boolean {
    const next = settled(p)
    if (next === p) return false
    save(storage, (p = next))
    return true
  }

  function change(patch: Partial<Persisted>): void {
    if ('seen' in patch) firstVisit = false
    p = settled({ ...p, ...patch })
    save(storage, p)
  }

  return {
    get current() {
      return p
    },
    get canUndo() {
      return undo !== null
    },
    update(patch, opts) {
      undo = null
      change(patch)
      if (!opts?.quiet) onChange()
    },
    updateUndoable(patch) {
      const before = { p, firstVisit, saved: storage.getItem(KEY) !== null }
      change(patch)
      undo = before
      onChange()
    },
    undo() {
      if (!undo) return
      const { saved } = undo
      ;({ p, firstVisit } = undo)
      undo = null
      // Nothing was saved before: leave nothing, so a reload is still a first visit.
      if (saved) save(storage, p)
      else storage.removeItem(KEY)
      settle()
      onChange()
    },
    forgetUndo() {
      undo = null
    },
    reset() {
      undo = null
      firstVisit = true
      storage.removeItem(KEY)
      p = defaults()
      settle()
      onChange()
    },
    reloadFromStorage() {
      undo = null
      // What the other tab saved already settled the first visit; storage emptied with nothing
      // written back (devtools, or a Reset with no data loaded) starts one afresh, as on boot.
      firstVisit = !storage.getItem(KEY)
      p = load(storage)
      settle()
      onChange()
    },
    threatsArrived(items) {
      threats = items
      if (settle()) undo = null
    },
  }
}
