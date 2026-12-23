/**
 * @fileoverview Synchronization engine.
 *
 * Coordinates synchronization between Trinity's browser storage and Supabase.
 * This is the only module that communicates with both persistence layers:
 *   LocalStorage/IndexedDB ⇄ sync.ts ⇄ Supabase
 *
 * Responsibilities:
 * - Prevent concurrent synchronization cycles.
 * - Coalesce synchronization requests received during an active cycle.
 * - Determine whether synchronization is currently possible.
 * - Upload pending local changes to Supabase.
 * - Download remote changes from Supabase.
 * - Preserve newer local changes made during synchronization.
 * - Mark successfully uploaded, unchanged records as synchronized.
 * - Notify subscribers after each completed synchronization cycle.
 *
 * This module intentionally contains no React code and should never
 * manipulate application state directly. React hooks should persist
 * changes locally first and then call {@link requestSync}.
 */

import * as indexedDb from '@/lib/indexed-db'
import * as supabaseDb from '@/lib/supabase-db'
import { createClient } from '@/supabase/client'
import type { Fast } from '@/types/fasting'
import type { WeightEntry } from '@/types/weight'
import { getProfile, saveProfile, updateProfile } from './profile'
import type { SyncListener } from '@/types/sync'
import {
  getLatestStreakHistoryResetAt,
  getValidStreakHistory,
} from './gamification'

/**
 * Represents the currently running synchronization loop, if any.
 *
 * Subsequent calls to {@link requestSync} return this same promise
 * rather than starting a concurrent synchronization loop.
 */
let syncPromise: Promise<void> | null = null

/**
 * Indicates whether a synchronization cycle has been requested.
 *
 * Multiple requests received during an active synchronization cycle
 * are coalesced into a single subsequent cycle.
 */
let syncRequested = false

/**
 * Subscribers to synchronization completion events.
 */
const syncListeners = new Set<SyncListener>()

/**
 * Subscribes to synchronization completion events.
 *
 * The listener is called after each successfully completed
 * synchronization cycle, allowing consumers to refresh state
 * derived from local persistence.
 *
 * @param listener The callback to invoke after each completed cycle.
 * @returns A function that removes the listener from the subscription.
 */
export const subscribeToSync = (listener: SyncListener): (() => void) => {
  syncListeners.add(listener)

  return () => {
    syncListeners.delete(listener)
  }
}

/**
 * Notifies all subscribers that a synchronization cycle has completed.
 *
 * Listeners use this notification to re-read locally persisted data
 * that may have been changed by the synchronization engine.
 */
const notifySyncListeners = (): void => {
  syncListeners.forEach((listener) => listener())
}

/**
 * Requests synchronization between local and remote persistence.
 *
 * This is the public entry point used throughout the application.
 *
 * If no synchronization loop is running, a new loop is started.
 * Otherwise, another synchronization cycle is requested and the
 * existing loop's promise is returned.
 *
 * Multiple requests received during an active cycle are coalesced
 * into a single subsequent cycle. This allows changes made during
 * synchronization to be processed without starting concurrent cycles.
 *
 * @returns A promise that resolves when the synchronization loop
 * finishes processing pending requests, or rejects if synchronization
 * fails.
 */
export const requestSync = (): Promise<void> => {
  syncRequested = true

  if (syncPromise) return syncPromise

  syncPromise = runSyncLoop().finally(() => {
    syncPromise = null
  })

  return syncPromise
}

/**
 * Processes pending synchronization requests sequentially.
 *
 * The pending request flag is cleared before each cycle so that
 * requests received during that cycle can schedule another one.
 *
 * The loop continues until no further synchronization requests
 * remain or a synchronization cycle fails.
 */
const runSyncLoop = async (): Promise<void> => {
  while (syncRequested) {
    syncRequested = false
    await sync()
  }
}

/**
 * Determines whether synchronization can currently proceed.
 *
 * Synchronization is skipped when there is no authenticated user.
 */
const canSync = async (): Promise<boolean> => {
  if (!navigator.onLine) return false

  const supabase = createClient()

  const {
    data: { session },
  } = await supabase.auth.getSession()

  return session !== null
}

/**
 * Performs a complete synchronization cycle.
 *
 * Each domain follows its own synchronization lifecycle.
 * Once all domains have been synchronized, subscribers are
 * notified so application state can reflect changes to
 * local persistence.
 */
const sync = async (): Promise<void> => {
  if (!(await canSync())) return

  await syncProfile()
  await syncEditableHistory()
  await syncStreakHistory()

  notifySyncListeners()
}

/**
 * Synchronizes the user's profile, uploading pending local
 * changes before incorporating remote changes.
 */
const syncProfile = async (): Promise<void> => {
  await uploadProfile()
  await downloadProfile()
}

/**
 * Synchronizes the user's editable fasting and weight histories.
 *
 * Pending local records and deletions are uploaded before
 * remote records and deletion tombstones are incorporated
 * into local persistence.
 */
const syncEditableHistory = async (): Promise<void> => {
  await Promise.all([uploadFasts(), uploadWeightEntries()])

  await uploadPendingDeletes()

  await Promise.all([downloadFasts(), downloadWeightEntries()])

  await Promise.all([
    downloadFastsDeletions(),
    downloadWeightEntriesDeletions(),
  ])
}

/**
 * Synchronizes immutable streak history while respecting the
 * most recent reset boundary.
 *
 * Reset reconciliation precedes the synchronization of
 * individual streak history entries.
 */
const syncStreakHistory = async (): Promise<void> => {
  await reconcileStreakHistoryReset()
  await uploadStreakHistory()
  await downloadStreakHistory()
}

/**
 * Uploads the local profile to the cloud.
 */
const uploadProfile = async () => {
  const profile = getProfile()
  if (!profile.needsSync) return

  const snapshot = JSON.stringify(profile)
  const syncedAt = new Date().toISOString()

  await supabaseDb.updateProfile({
    ...profile,
    lastSyncedAt: syncedAt,
  })

  const currentProfile = getProfile()

  // Preserve local changes made during the upload.
  if (JSON.stringify(currentProfile) !== snapshot) return

  saveProfile({
    ...currentProfile,
    lastSyncedAt: syncedAt,
    needsSync: false,
  })
}

/**
 * Uploads all locally modified fasts to Supabase.
 *
 * Records are uploaded using an upsert operation so both newly created
 * and previously existing fasts are synchronized with a single request.
 *
 * Successfully uploaded fasts are marked as synchronized locally.
 */
const uploadFasts = async (): Promise<void> => {
  const fasts: Fast[] = await indexedDb.getFasts()

  const fastsNeedingSync = fasts.filter((fast) => fast.needsSync === true)
  if (fastsNeedingSync.length === 0) return

  await supabaseDb.upsertFasts(fastsNeedingSync)

  // Every uploaded fast needs its needSync set to false.
  fastsNeedingSync.forEach((fast) => (fast.needsSync = false))

  // Persist the updated fasts back to IndexedDB.
  await Promise.all(fastsNeedingSync.map((fast) => indexedDb.updateFast(fast)))
}

/**
 * Uploads all locally modified weight entries to Supabase.
 *
 * Records are uploaded using an upsert operation so both newly created
 * and previously existing weight entries are synchronized with a single
 * request.
 *
 * Successfully uploaded entries are marked as synchronized locally.
 */
const uploadWeightEntries = async (): Promise<void> => {
  const weightEntries: WeightEntry[] = await indexedDb.getWeightEntries()

  const weightEntriesNeedingSync = weightEntries.filter(
    (entry) => entry.needsSync === true,
  )
  if (weightEntriesNeedingSync.length === 0) return

  await supabaseDb.upsertWeightEntries(weightEntriesNeedingSync)

  // Every uploaded weight entry needs its needSync set to false.
  weightEntriesNeedingSync.forEach((entry) => (entry.needsSync = false))

  // Persist the updated entry back to IndexedDB.
  await Promise.all(
    weightEntriesNeedingSync.map((entry) => indexedDb.updateWeightEntry(entry)),
  )
}

/**
 * Uploads all pending deletions.
 *
 * Each pending deletion is synchronized in three steps:
 *
 * 1. Delete the corresponding entity from Supabase.
 * 2. Create a deletion tombstone in Supabase.
 * 3. Remove the pending deletion from IndexedDB.
 *
 * If any step fails for a particular deletion, that deletion remains in the
 * local pending delete queue so it can be retried during the next
 * synchronization.
 */
const uploadPendingDeletes = async (): Promise<void> => {
  const pendingDeletes = await indexedDb.getPendingDeletes()
  if (pendingDeletes.length === 0) return

  for (const pendingDelete of pendingDeletes) {
    switch (pendingDelete.entity) {
      case 'fast': {
        await supabaseDb.deleteFast(pendingDelete.entityId)
        await supabaseDb.addFastDeletion(pendingDelete)
        break
      }

      case 'weightEntry': {
        await supabaseDb.deleteWeightEntry(pendingDelete.entityId)
        await supabaseDb.addWeightEntryDeletion(pendingDelete)
        break
      }
    }

    await indexedDb.removePendingDelete(pendingDelete.id)
  }
}

/**
 * Downloads the latest profile from Supabase.
 */
const downloadProfile = async () => {
  const remoteProfile = await supabaseDb.getProfile()
  const localProfile = getProfile()

  if (localProfile.needsSync) return

  if (
    remoteProfile.lastSyncedAt &&
    (!localProfile.lastSyncedAt ||
      remoteProfile.lastSyncedAt > localProfile.lastSyncedAt)
  ) {
    saveProfile(remoteProfile)
  }
}

/**
 * Downloads missing or newer fasts from Supabase.
 *
 * A remote fast is downloaded when it does not exist locally or when the
 * remote version is newer than the local version.
 *
 * Local fasts with pending changes are not overwritten, because those
 * changes have not yet been uploaded to Supabase.
 */
const downloadFasts = async (): Promise<void> => {
  const remoteFasts = await supabaseDb.getFasts()
  const localFasts = await indexedDb.getFasts()

  const localFastsById = new Map(localFasts.map((fast) => [fast.id, fast]))

  const fastsToAdd = remoteFasts.filter(
    (remoteFast) => !localFastsById.has(remoteFast.id),
  )

  const fastsToUpdate = remoteFasts.filter((remoteFast) => {
    const localFast = localFastsById.get(remoteFast.id)

    if (!localFast) return false
    if (localFast.needsSync) return false

    return remoteFast.updatedAt > localFast.updatedAt
  })

  if (fastsToAdd.length === 0 && fastsToUpdate.length === 0) return

  await Promise.all([
    ...fastsToAdd.map((fast) => indexedDb.addFast(fast)),
    ...fastsToUpdate.map((fast) => indexedDb.updateFast(fast)),
  ])
}

/**
 * Downloads missing or newer weight entries from Supabase.
 *
 * A remote weight entry is downloaded when it does not exist locally or
 * when the remote version is newer than the local version.
 *
 * Local entries with pending changes are not overwritten, because those
 * changes have not yet been uploaded to Supabase.
 */
const downloadWeightEntries = async (): Promise<void> => {
  const remoteWeightEntries = await supabaseDb.getWeightEntries()
  const localWeightEntries = await indexedDb.getWeightEntries()

  const localEntriesById = new Map(
    localWeightEntries.map((entry) => [entry.id, entry]),
  )

  const entriesToAdd = remoteWeightEntries.filter(
    (remoteEntry) => !localEntriesById.has(remoteEntry.id),
  )

  const entriesToUpdate = remoteWeightEntries.filter((remoteEntry) => {
    const localEntry = localEntriesById.get(remoteEntry.id)

    if (!localEntry) return false
    if (localEntry.needsSync) return false

    return remoteEntry.updatedAt > localEntry.updatedAt
  })

  if (entriesToAdd.length === 0 && entriesToUpdate.length === 0) return

  await Promise.all([
    ...entriesToAdd.map((entry) => indexedDb.addWeightEntry(entry)),
    ...entriesToUpdate.map((entry) => indexedDb.updateWeightEntry(entry)),
  ])
}

/**
 * Downloads deleted fast tombstones.
 *
 * Every downloaded tombstone represents a fast that no longer exists.
 * The corresponding local fast is removed if present.
 */
const downloadFastsDeletions = async (): Promise<void> => {
  const remoteDeletions = await supabaseDb.getFastsDeletions()
  if (remoteDeletions.length === 0) return

  await Promise.all(
    remoteDeletions.map((deletion) => indexedDb.deleteFast(deletion.entityId)),
  )
}

/**
 * Downloads deleted weight entry tombstones.
 *
 * Every downloaded tombstone represents a weight entry that no longer
 * exists. The corresponding local weight entry is removed if present.
 */
const downloadWeightEntriesDeletions = async (): Promise<void> => {
  const remoteDeletions = await supabaseDb.getWeightEntriesDeletions()
  if (remoteDeletions.length === 0) return

  await Promise.all(
    remoteDeletions.map((deletion) =>
      indexedDb.deleteWeightEntry(deletion.entityId),
    ),
  )
}

/**
 * Reconciles the streak history reset boundary with the cloud
 * and removes obsolete local history.
 *
 * Local changes made during the remote request are preserved.
 *
 * @return The latest locally known reset timestamp.
 */
const reconcileStreakHistoryReset = async (): Promise<string | null> => {
  const remoteResetAt = await supabaseDb.reconcileStreakHistoryReset(
    getProfile().streakHistoryResetAt,
  )

  const updatedProfile = updateProfile((profile) => ({
    ...profile,
    streakHistoryResetAt: getLatestStreakHistoryResetAt(
      profile.streakHistoryResetAt,
      remoteResetAt,
    ),
  }))

  await indexedDb.deleteStreakHistoryThrough(
    updatedProfile.streakHistoryResetAt,
  )

  return updatedProfile.streakHistoryResetAt
}

/**
 * Uploads valid streak history entries that are pending
 * synchronization.
 */
const uploadStreakHistory = async (): Promise<void> => {
  const history = await indexedDb.getStreakHistory()
  const { streakHistoryResetAt } = getProfile()

  const historyNeedingSync = getValidStreakHistory(
    history,
    streakHistoryResetAt,
  ).filter((item) => item.needsSync)

  if (historyNeedingSync.length === 0) return

  await supabaseDb.insertStreakHistory(historyNeedingSync)

  await Promise.all(
    historyNeedingSync.map(indexedDb.markStreakHistoryItemAsSynced),
  )
}

/**
 * Downloads remote streak history and incorporates entries
 * that remain valid under the latest reset boundary.
 */
const downloadStreakHistory = async (): Promise<void> => {
  const remoteHistory = await supabaseDb.getStreakHistory()

  await reconcileStreakHistoryReset()

  const validRemoteHistory = getValidStreakHistory(
    remoteHistory,
    getProfile().streakHistoryResetAt,
  )

  await indexedDb.mergeStreakHistory(validRemoteHistory)

  // Protect against a local reset made during the merge.
  await indexedDb.deleteStreakHistoryThrough(getProfile().streakHistoryResetAt)
}
