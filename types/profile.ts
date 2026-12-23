import type {
  FastingPlanId,
  FastingSession,
  PreferredFastStartTime,
} from './fasting'

/**
 * Represents the user's persistent profile, including their gamification
 * progress, fasting preferences, active fasting session, and
 * synchronization metadata.
 */
export interface Profile {
  /** The total experience points (XP) earned by the user. */
  xp: number

  /** The number of Anchors available to the user. */
  anchors: number

  /** Whether the profile contains changes pending synchronization. */
  needsSync: boolean

  /**
   * The user's longest recorded fasting streak.
   *
   * This personal record is persisted independently of streak history
   * and may be retained when the streak history is reset.
   */
  longestStreak: number

  /**
   * The ISO 8601 timestamp of the last successful profile synchronization,
   * or null if the profile has never been synchronized.
   */
  lastSyncedAt: string | null

  /** The user's target weight in kilograms, or null if not set. */
  targetWeightKg: number | null

  /** The identifier of the user's selected fasting plan, or null if not set. */
  fastingPlanId: FastingPlanId | null

  /** The user's active fasting or eating session, or null if none exists. */
  fastingSession: FastingSession | null

  /** The user's preferred fasting start time, or null if not set. */
  preferredFastStartTime: PreferredFastStartTime | null

  /**
   * The timestamp of the most recent streak history reset.
   *
   * A value of null indicates that streak history has never
   * been reset.
   */
  streakHistoryResetAt: string | null
}
