/**
 * @fileoverview Supabase persistence utilities.
 *
 * Provides low-level CRUD operations for Trinity's Supabase database.
 *
 * This module intentionally contains no synchronization logic.
 * Synchronization is coordinated by `lib/sync.ts`, which uses this
 * module together with `lib/indexed-db.ts`.
 */

import { createClient } from '@/supabase/client'
import type {
  Database,
  Json,
  Tables,
  TablesInsert,
  TablesUpdate,
} from '@/types/database'
import type {
  Fast,
  FastingPlanId,
  FastingSession,
  PreferredFastStartTime,
} from '@/types/fasting'
import type { StreakHistoryItem, StreakStatus } from '@/types/gamification'
import type { Profile } from '@/types/profile'
import type { PendingDelete, PendingDeleteEntity } from '@/types/sync'
import type { WeightEntry } from '@/types/weight'
import { SupabaseClient } from '@supabase/supabase-js'

/**
 * Returns the authenticated user's profile.
 *
 * @returns The user's profile.
 */
export const getProfile = async (): Promise<Profile> => {
  const supabase = createClient()

  const { data, error } = await supabase.from('profiles').select().single()

  if (error) {
    throw Error('Fetching profile failed', {
      cause: error,
    })
  }

  return toProfile(data)
}

/**
 * Updates the authenticated user's profile.
 *
 * @param profile The updated profile.
 */
export const updateProfile = async (profile: Profile) => {
  const supabase = createClient()
  const profileId = await getProfileId(supabase)

  const { error } = await supabase
    .from('profiles')
    .update(toProfileRow(profile, profileId))
    .eq('id', profileId)

  if (error) {
    throw Error('Updating profile failed', {
      cause: error,
    })
  }
}

/**
 * Returns all historical fast records.
 *
 * @returns All stored fasts.
 */
export const getFasts = async (): Promise<Fast[]> => {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('fasts')
    .select()
    .order('ended_at', { ascending: false })

  if (error) {
    throw Error('Fetching fasts failed', {
      cause: error,
    })
  }

  return data.map(toFast)
}

/**
 * Inserts or updates multiple fasts.
 *
 * If a fast with the same primary key already exists, it is updated.
 * Otherwise a new row is inserted.
 *
 * @param fasts The fasts to synchronize.
 */
export const upsertFasts = async (fasts: Fast[]) => {
  const supabase = createClient()
  const profileId = await getProfileId(supabase)

  const fastRows = fasts.map((fast) => toFastRow(fast, profileId))
  const { error } = await supabase.from('fasts').upsert(fastRows)

  if (error) {
    throw Error('Upserting fasts failed', {
      cause: error,
    })
  }
}

/**
 * Deletes a fast.
 *
 * @param id The identifier of the fast to delete.
 */
export const deleteFast = async (id: string) => {
  const supabase = createClient()
  const { error } = await supabase.from('fasts').delete().eq('id', id)

  if (error) {
    throw Error('Deleting fast failed', {
      cause: error,
    })
  }
}

/**
 * Returns all weight entries.
 *
 * @returns All stored weight entries.
 */
export const getWeightEntries = async (): Promise<WeightEntry[]> => {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('weight_entries')
    .select()
    .order('recorded_at', { ascending: false })

  if (error) {
    throw Error('Fetching weight entries failed', {
      cause: error,
    })
  }

  return data.map(toWeightEntry)
}

/**
 * Inserts or updates multiple weight entries.
 *
 * If a weight entry with the same primary key already exists, it is
 * updated. Otherwise a new row is inserted.
 *
 * @param weightEntries The weight entries to synchronize.
 */
export const upsertWeightEntries = async (weightEntries: WeightEntry[]) => {
  const supabase = createClient()
  const profileId = await getProfileId(supabase)

  const weightEntryRows = weightEntries.map((entry) =>
    toWeightEntryRow(entry, profileId),
  )

  const { error } = await supabase
    .from('weight_entries')
    .upsert(weightEntryRows)

  if (error) {
    throw Error('Upserting weight entries failed', {
      cause: error,
    })
  }
}

/**
 * Deletes a weight entry.
 *
 * @param id The identifier of the weight entry to delete.
 */
export const deleteWeightEntry = async (id: string) => {
  const supabase = createClient()

  const { error } = await supabase.from('weight_entries').delete().eq('id', id)

  if (error) {
    throw Error('Deleting weight entry failed', {
      cause: error,
    })
  }
}

/**
 * Returns the authenticated user's profile identifier.
 *
 * In Trinity, the `profiles.id` primary key is the same as the authenticated
 * user's `auth.users.id`. This helper retrieves that identifier for use when
 * reading from or writing to profile-owned tables.
 *
 * @throws {Error} If there is no authenticated user.
 * @returns The authenticated user's profile identifier.
 */
export const getProfileId = async (
  supabase: SupabaseClient<Database>,
): Promise<string> => {
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) throw new Error('No authenticated user.')

  return user.id
}

/**
 * Returns all deleted fast tombstones.
 *
 * @returns All deleted fast tombstones.
 */
export const getFastsDeletions = async (): Promise<PendingDelete[]> => {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('fasts_deletions')
    .select()
    .order('deleted_at', { ascending: true })

  if (error) {
    throw Error('Fetching fast deletions failed', {
      cause: error,
    })
  }

  return data.map((item) => toPendingDelete(item, 'fast'))
}

/**
 * Persists a deleted fast tombstone.
 *
 * @param pendingDelete The deleted fast to persist.
 */
export const addFastDeletion = async (pendingDelete: PendingDelete) => {
  const supabase = createClient()
  const profileId = await getProfileId(supabase)

  const { error } = await supabase
    .from('fasts_deletions')
    .insert(toDeletionRow(pendingDelete, profileId))

  if (error) {
    throw Error('Inserting fast deletion failed', {
      cause: error,
    })
  }
}

/**
 * Removes a deleted fast tombstone.
 *
 * @param id The identifier of the deleted fast tombstone.
 */
export const removeFastDeletion = async (id: string) => {
  const supabase = createClient()

  const { error } = await supabase.from('fasts_deletions').delete().eq('id', id)

  if (error) {
    throw Error('Removing fast deletion failed', {
      cause: error,
    })
  }
}

/**
 * Returns all deleted weight entry tombstones.
 *
 * @returns All deleted weight entry tombstones.
 */
export const getWeightEntriesDeletions = async (): Promise<PendingDelete[]> => {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('weight_entries_deletions')
    .select()
    .order('deleted_at', { ascending: true })

  if (error) {
    throw Error('Fetching weight entry deletions failed', {
      cause: error,
    })
  }

  return data.map((item) => toPendingDelete(item, 'weightEntry'))
}

/**
 * Persists a deleted weight entry tombstone.
 *
 * @param pendingDelete The deleted weight entry to persist.
 */
export const addWeightEntryDeletion = async (pendingDelete: PendingDelete) => {
  const supabase = createClient()
  const profileId = await getProfileId(supabase)

  const { error } = await supabase
    .from('weight_entries_deletions')
    .insert(toDeletionRow(pendingDelete, profileId))

  if (error) {
    throw Error('Inserting weight entry deletion failed', {
      cause: error,
    })
  }
}

/**
 * Removes a deleted weight entry tombstone.
 *
 * @param id The identifier of the deleted weight entry tombstone.
 */
export const removeWeightEntryDeletion = async (id: string) => {
  const supabase = createClient()

  const { error } = await supabase
    .from('weight_entries_deletions')
    .delete()
    .eq('id', id)

  if (error) {
    throw Error('Removing weight entry deletion failed', {
      cause: error,
    })
  }
}

/**
 * Converts a local {@link Fast} into a Supabase fast row.
 *
 * @param fast The local fast.
 * @param profileId The owning profile's identifier.
 * @returns The corresponding database row.
 */
const toFastRow = (fast: Fast, profileId: string): TablesInsert<'fasts'> => {
  return {
    id: fast.id,
    profile_id: profileId,
    started_at: fast.startedAt,
    ended_at: fast.endedAt,
    plan_id: fast.planId,
    streak_status: fast.streakStatus,
  }
}

/**
 * Converts a Supabase fast row into a local {@link Fast}.
 *
 * Downloaded fasts are always synchronized and therefore have
 * {@link Fast.needsSync} set to false.
 *
 * @param row The database row.
 * @returns The corresponding local fast.
 */
const toFast = (row: Tables<'fasts'>): Fast => {
  return {
    id: row.id,
    needsSync: false,
    endedAt: row.ended_at,
    startedAt: row.started_at,
    updatedAt: row.updated_at,
    planId: row.plan_id as FastingPlanId,
    streakStatus: row.streak_status as StreakStatus,
  }
}

/**
 * Converts a local {@link WeightEntry} into a Supabase row.
 *
 * @param weightEntry The local weight entry.
 * @param profileId The owning profile's identifier.
 * @returns The corresponding database row.
 */
const toWeightEntryRow = (
  weightEntry: WeightEntry,
  profileId: string,
): TablesInsert<'weight_entries'> => {
  return {
    id: weightEntry.id,
    profile_id: profileId,
    recorded_at: weightEntry.recordedAt,
    weight_kg: weightEntry.weightKg,
  }
}

/**
 * Converts a Supabase fast row into a local {@link WeightEntry}.
 *
 * Downloaded entries are always synchronized and therefore have
 * {@link WeightEntry.needsSync} set to false.
 *
 * @param row The database row.
 * @returns The corresponding local weight entry.
 */
const toWeightEntry = (row: Tables<'weight_entries'>): WeightEntry => {
  return {
    id: row.id,
    needsSync: false,
    weightKg: row.weight_kg,
    recordedAt: row.recorded_at,
    updatedAt: new Date().toISOString(),
  }
}

/**
 * Converts a Supabase deletion tombstone into a local
 * {@link PendingDelete}.
 *
 * @param row The database row.
 * @param entity The type of deleted entity represented by the row.
 * @returns The corresponding local pending deletion.
 */
const toPendingDelete = (
  row: Tables<'fasts_deletions'> | Tables<'weight_entries_deletions'>,
  entity: PendingDeleteEntity,
): PendingDelete => ({
  id: row.id,
  entity,
  entityId: row.entity_id,
  deletedAt: row.deleted_at,
})

/**
 * Converts a local {@link PendingDelete} into a Supabase deletion row.
 *
 * @param pendingDelete The local pending deletion.
 * @param profileId The owning profile's identifier.
 * @returns The corresponding database row.
 */
const toDeletionRow = (
  pendingDelete: PendingDelete,
  profileId: string,
):
  | TablesInsert<'fasts_deletions'>
  | TablesInsert<'weight_entries_deletions'> => ({
  id: pendingDelete.id,
  profile_id: profileId,
  entity_id: pendingDelete.entityId,
  deleted_at: pendingDelete.deletedAt,
})

/**
 * Converts a Supabase profile row into a local {@link Profile}.
 *
 * Downloaded profiles are always synchronized and therefore have
 * {@link Profile.needsSync} set to false.
 *
 * @param row The database row.
 * @returns The corresponding local profile.
 */
const toProfile = (row: Tables<'profiles'>): Profile => {
  return {
    xp: row.xp,
    longestStreak: row.longest_streak,
    anchors: row.anchors,

    fastingPlanId: row.fasting_plan_id,
    fastingSession: row.fasting_session as FastingSession | null,
    preferredFastStartTime:
      row.preferred_fast_start_time as PreferredFastStartTime | null,

    targetWeightKg: row.target_weight_kg,

    lastSyncedAt: row.last_synced_at,
    needsSync: false,

    streakHistoryResetAt: row.streak_history_reset_at,
  }
}

/**
 * Converts a local {@link Profile} into a Supabase profile row.
 *
 * Synchronization metadata is intentionally omitted because it is managed
 * by the synchronization engine.
 *
 * @param profile The local profile.
 * @param profileId The owning profile's identifier.
 * @returns The corresponding database row.
 */
const toProfileRow = (
  profile: Profile,
  profileId: string,
): TablesUpdate<'profiles'> => ({
  id: profileId,

  fasting_plan_id: profile.fastingPlanId,
  fasting_session: profile.fastingSession as Json,
  preferred_fast_start_time: profile.preferredFastStartTime as Json,

  target_weight_kg: profile.targetWeightKg,

  xp: profile.xp,
  anchors: profile.anchors,
  longest_streak: profile.longestStreak,

  last_synced_at: profile.lastSyncedAt,
})

/**
 * Fetches all streak history entries accessible to the current user,
 * ordered chronologically by their timestamps.
 *
 * Downloaded entries are marked as synchronized.
 *
 * @returns The user's streak history.
 * @throws If the database query fails.
 */
export const getStreakHistory = async (): Promise<StreakHistoryItem[]> => {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('streak_history')
    .select()
    .order('date', { ascending: true })

  if (error) {
    throw Error('Fetching streak history failed', {
      cause: error,
    })
  }

  return data.map(toStreakHistory)
}

/**
 * Converts a database streak history row into a local history item.
 *
 * Database entries are considered synchronized because they have
 * already been persisted remotely.
 *
 * @param row - The database row to convert.
 * @returns The corresponding local streak history item.
 */
const toStreakHistory = (row: Tables<'streak_history'>): StreakHistoryItem => {
  return {
    id: row.id,
    date: new Date(row.date),
    status: row.status as StreakStatus,
    needsSync: false,
  }
}

/**
 * Converts a local streak history item into a database insert row.
 *
 * @param item - The local history item to convert.
 * @param profileId - The ID of the profile that owns the entry.
 * @returns The corresponding database insert row.
 */
const toStreakHistoryRow = (
  item: StreakHistoryItem,
  profileId: string,
): TablesInsert<'streak_history'> => {
  return {
    id: item.id,
    profile_id: profileId,
    date: item.date.toISOString(),
    status: item.status,
  }
}

/**
 * Reconciles the local and remote streak history reset timestamps.
 *
 * The latest reset is persisted remotely, and obsolete remote
 * history is deleted within the same transaction.
 *
 * @param resetAt - The most recent locally known reset timestamp.
 * @return The authoritative remote reset timestamp.
 */
export const reconcileStreakHistoryReset = async (
  resetAt: string | null,
): Promise<string | null> => {
  const supabase = createClient()

  const { data, error } = await supabase.rpc(
    'reconcile_streak_history_reset',
    resetAt === null ? {} : { requested_reset_at: resetAt },
  )

  if (error) {
    throw Error('Reconciling streak history reset failed', {
      cause: error,
    })
  }

  return data
}

/**
 * Uploads recorded streak outcomes without modifying existing
 * remote entries.
 *
 * Previously uploaded entries are ignored, allowing failed
 * synchronization attempts to be retried safely.
 *
 * @param history - The streak history entries to upload.
 */
export const insertStreakHistory = async (
  history: StreakHistoryItem[],
): Promise<void> => {
  if (history.length === 0) return

  const supabase = createClient()
  const profileId = await getProfileId(supabase)

  const rows = history.map((item) => toStreakHistoryRow(item, profileId))

  const { error } = await supabase.from('streak_history').upsert(rows, {
    onConflict: 'id',
    ignoreDuplicates: true,
  })

  if (error) {
    throw Error('Uploading streak history failed', {
      cause: error,
    })
  }
}
