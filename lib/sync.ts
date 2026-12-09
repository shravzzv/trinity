/**
 * @fileoverview Synchronization engine.
 *
 * Coordinates synchronization between Trinity's browser storage and Supabase.
 * This is the only module that communicates with both persistence layers:
 *   LocalStorage/IndexedDB  ⇄  sync.ts  ⇄  Supabase
 *
 * Responsibilities:
 * - Prevent concurrent synchronization attempts.
 * - Determine whether synchronization is currently possible.
 * - Upload local changes to Supabase.
 * - Download remote changes from Supabase.
 * - Mark successfully uploaded records as synchronized.
 *
 * This module intentionally contains no React code and should never
 * manipulate application state directly. React hooks should update the
 * local database first and then call `requestSync()`.
 */

import * as indexedDb from '@/lib/indexed-db'
import * as supabaseDb from '@/lib/supabase-db'
import { createClient } from '@/supabase/client'
import type { Fast } from '@/types/fasting'
import type { WeightEntry } from '@/types/weight'
import { getProfile, saveProfile } from './profile'
import type { SyncListener } from '@/types/sync'
import type { StreakHistoryItem } from '@/types/gamification'

/**
 * Represents the currently running synchronization, if any.
 *
 * When a synchronization is in progress, subsequent calls to
 * {@link requestSync} return this same promise rather than starting
 * another synchronization.
 */
let syncPromise: Promise<void> | null = null

/**
 * Subscribers waiting to be notified when synchronization completes.
 */
const syncListeners = new Set<SyncListener>()

/**
 * Subscribes to synchronization completion events.
 *
 * The listener is called after a synchronization cycle completes,
 * allowing consumers to refresh state derived from local persistence.
 *
 * @param listener The callback to invoke after synchronization completes.
 * @returns A function that removes the listener from the subscription.
 */
export const subscribeToSync = (listener: SyncListener): (() => void) => {
  syncListeners.add(listener)

  return () => {
    syncListeners.delete(listener)
  }
}

/**
 * Notifies all subscribers that synchronization has completed.
 *
 * Listeners use this notification to re-read any locally persisted data
 * that may have been changed by the synchronization engine.
 */
const notifySyncListeners = (): void => {
  syncListeners.forEach((listener) => listener())
}

/**
 * Requests a synchronization.
 *
 * This is the public entry point used throughout the application.
 *
 * If a synchronization is already in progress, no additional
 * synchronization is started. Instead, the promise for the existing
 * synchronization is returned so callers can wait for it to finish.
 *
 * Synchronization requests are therefore deduplicated: multiple requests
 * made while a synchronization is in progress share the same
 * synchronization cycle.
 *
 * Requests are not coalesced. If a change occurs after the relevant
 * part of the active synchronization has already completed, that change
 * is not guaranteed to trigger another synchronization automatically.
 *
 * @returns A promise that resolves when the active synchronization
 * finishes.
 */
export const requestSync = (): Promise<void> => {
  if (syncPromise) return syncPromise

  syncPromise = sync().finally(() => {
    syncPromise = null
  })

  return syncPromise
}

/**
 * Performs a complete synchronization cycle.
 *
 * Synchronization uploads pending local changes before downloading
 * remote changes. Once both phases complete, subscribers are notified
 * so application state can reflect any changes made to local
 * persistence.
 */
const sync = async (): Promise<void> => {
  if (!(await canSync())) return

  // These phases are intentionally sequential.
  await uploadPendingChanges()
  await downloadRemoteChanges()

  notifySyncListeners()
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
 * Uploads every locally modified record to Supabase.
 */
const uploadPendingChanges = async (): Promise<void> => {
  await Promise.all([
    uploadProfile(),
    uploadFasts(),
    uploadWeightEntries(),
    uploadPendingDeletes(),
    uploadStreakHistory(),
  ])
}

/**
 * Downloads remote changes from Supabase.
 */
const downloadRemoteChanges = async (): Promise<void> => {
  await Promise.all([
    downloadProfile(),
    downloadFasts(),
    downloadWeightEntries(),
    downloadFastsDeletions(),
    downloadWeightEntriesDeletions(),
    downloadStreakHistory(),
  ])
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
 * Uploads locally stored streak history entries that are pending synchronization.
 *
 * Successfully uploaded entries are marked as synchronized in IndexedDB.
 */
const uploadStreakHistory = async () => {
  const streakHistory: StreakHistoryItem[] = await indexedDb.getStreakHistory()
  if (streakHistory.length === 0) return

  const historyNeedingSync = streakHistory.filter(
    (item) => item.needsSync === true,
  )
  if (historyNeedingSync.length === 0) return

  await supabaseDb.insertStreakHistory(historyNeedingSync)

  await Promise.all(
    historyNeedingSync.map(indexedDb.markStreakHistoryItemAsSynced),
  )
}

/**
 * Downloads and syncs streak history entries from the cloud which
 * aren't yet present locally.
 */
const downloadStreakHistory = async () => {
  const remoteHistory = await supabaseDb.getStreakHistory()
  const localHistory = await indexedDb.getStreakHistory()

  if (remoteHistory.length === 0 && localHistory.length === 0) return

  const localHistoryById = new Map(localHistory.map((item) => [item.id, item]))

  const remoteHistoryToLocalize = remoteHistory.filter(
    (remoteItem) => !localHistoryById.has(remoteItem.id),
  )

  if (remoteHistoryToLocalize.length === 0) return

  await Promise.all(
    remoteHistoryToLocalize.map((item) => indexedDb.addStreakHistoryItem(item)),
  )
}
