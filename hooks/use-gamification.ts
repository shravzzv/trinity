/**
 * @fileoverview Contains a custom hook to manage state concerning
 * Trinity's gamification domain.
 */

'use client'

import { INITIAL_ANCHORS } from '@/constants/gamification'
import {
  getCurrentStreak,
  getLatestStreakHistoryResetAt,
  getLevelForXp,
  getValidStreakHistory,
  isStreakHistoryItemObsolete,
  shouldAwardAnchor,
  shouldCelebrateStreak,
} from '@/lib/gamification'
import { getProfile, updateProfile } from '@/lib/profile'
import { requestSync, subscribeToSync } from '@/lib/sync'
import type {
  Achievement,
  RecordStreakOutcomeParams,
  ResetStreakHistoryParams,
  StreakHistoryItem,
} from '@/types/gamification'
import { useEffect, useState } from 'react'
import { v4 as uuidv4 } from 'uuid'
import * as indexedDb from '@/lib/indexed-db'

/**
 * Result returned by {@link useGamification}.
 *
 * Exposes the user's current gamification progress and methods for
 * updating it.
 */
interface UseGamificationResult {
  /**
   * The user's total experience points.
   */
  xp: number

  /**
   * The number of unused Anchors available.
   */
  anchors: number

  /**
   * Whether the gamification state is currently being restored or synchronized.
   */
  isLoading: boolean

  /**
   * Awards experience points to the user.
   *
   * @param amount The amount of XP to award.
   */
  awardXp: (amount: number) => void

  /**
   * Awards an Anchor to the user.
   */
  awardAnchor: () => void

  /**
   * Spends one available Anchor.
   *
   * If no Anchors are available, this method has no effect.
   */
  spendAnchor: () => void

  /**
   * The next achievement waiting to be presented to the user.
   *
   * Returns `null` when there are no pending achievements.
   */
  currentAchievement: Achievement | null

  /**
   * Dismisses the current achievement.
   *
   * If additional achievements are waiting, the next one becomes current.
   */
  dismissAchievement: () => void

  /**
   * The authoritative history of recorded fasting outcomes.
   * Used to derive the current streak and streak calendar.
   */
  streakHistory: StreakHistoryItem[]

  /**
   * Records a fasting outcome in the streak history.
   *
   * The new entry is persisted locally and queued for synchronization
   * with the cloud.
   *
   * @param outcome - The fasting outcome to record.
   * @throws If the outcome cannot be persisted locally.
   */
  recordStreakOutcome: (outcome: RecordStreakOutcomeParams) => Promise<void>

  /**
   * Clears the user's streak history, resetting their current streak
   * and streak calendar.
   *
   * The longest streak record is retained if requested.
   *
   * @param params - Options controlling which streak data is retained.
   */
  resetStreakHistory: (params: ResetStreakHistoryParams) => Promise<void>

  /**
   * The user's longest recorded fasting streak.
   * This personal record may be retained independently of streak history.
   */
  longestStreak: number
}

/**
 * Manages Trinity's gamification state.
 *
 * This hook owns the user's gamification progress, including their
 * streak, available Anchors, XP, and level. It exposes the current
 * values along with domain-specific actions for updating them as the
 * user progresses through the app.
 *
 * Gamification state is independent of fasting and weight states. While
 * fasting and weight events may trigger gamification changes, the rules
 * for awarding streaks, XP, levels, and Anchors belong here.
 */
export const useGamification = (): UseGamificationResult => {
  const [xp, setXp] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [longestStreak, setLongestStreak] = useState(0)
  const [anchors, setAnchors] = useState(INITIAL_ANCHORS)
  const [achievements, setAchievements] = useState<Achievement[]>([])
  const [streakHistory, setStreakHistory] = useState<StreakHistoryItem[]>([])

  const queueAchievement = (achievement: Achievement) => {
    setAchievements((prev) => [...prev, achievement])
  }

  const dismissAchievement = () => {
    setAchievements((prev) => prev.slice(1))
  }

  const celebrateStreak = (streak: number) => {
    queueAchievement({
      type: 'streak',
      title: `${streak} day streak!`,
      description: 'Your consistency is paying off. Keep the momentum going!',
    })
  }

  const awardXp = (amount: number) => {
    const previousXp = getProfile().xp

    const updatedProfile = updateProfile((profile) => ({
      ...profile,
      xp: profile.xp + amount,
      needsSync: true,
    }))

    const nextXp = updatedProfile.xp
    const previousLevel = getLevelForXp(previousXp)
    const nextLevel = getLevelForXp(nextXp)

    setXp(nextXp)

    if (nextLevel > previousLevel) {
      const updatedProfile = updateProfile((profile) => ({
        ...profile,
        anchors: profile.anchors + nextLevel,
        needsSync: true,
      }))

      setAnchors(updatedProfile.anchors)

      queueAchievement({
        type: 'level',
        title: `Level ${nextLevel} reached!`,
        description: `Congratulations! You earned ${nextLevel} ${nextLevel === 1 ? 'Anchor' : 'Anchors'} as a reward for leveling up. Keep going!`,
      })
    }

    void requestSync()
  }

  const awardAnchor = () => {
    const updatedProfile = updateProfile((profile) => ({
      ...profile,
      anchors: profile.anchors + 1,
      needsSync: true,
    }))

    setAnchors(updatedProfile.anchors)

    queueAchievement({
      type: 'anchor',
      title: 'Anchor earned!',
      description:
        'Congratulations, you earned an Anchor by maintaining your fasting streak!',
    })

    void requestSync()
  }

  const spendAnchor = () => {
    const updatedProfile = updateProfile((profile) => ({
      ...profile,
      anchors: Math.max(profile.anchors - 1, 0),
      needsSync: true,
    }))

    setAnchors(updatedProfile.anchors)

    void requestSync()
  }

  /**
   * Records a fasting outcome in the streak history and updates
   * the user's gamification progress accordingly.
   *
   * @param outcome - The fasting outcome to record.
   * @throws If the outcome cannot be persisted locally.
   */
  const recordStreakOutcome = async ({
    date,
    status,
  }: RecordStreakOutcomeParams) => {
    const newStreakHistoryItem: StreakHistoryItem = {
      id: uuidv4(),
      date,
      status,
      needsSync: true,
    }

    if (
      isStreakHistoryItemObsolete(
        newStreakHistoryItem,
        getProfile().streakHistoryResetAt,
      )
    ) {
      return
    }

    let prevHistory: StreakHistoryItem[] = []

    setStreakHistory((prev) => {
      if (!prev) return prev

      prevHistory = prev
      return [...prev, newStreakHistoryItem]
    })

    const currentStreak = getCurrentStreak([
      ...streakHistory,
      newStreakHistoryItem,
    ])

    if (currentStreak > getProfile().longestStreak) {
      const updatedProfile = updateProfile((profile) => ({
        ...profile,
        longestStreak: Math.max(profile.longestStreak, currentStreak),
        needsSync: true,
      }))

      setLongestStreak(updatedProfile.longestStreak)
    }

    try {
      await indexedDb.addStreakHistoryItem(newStreakHistoryItem)
      void requestSync()
    } catch (error) {
      setStreakHistory(prevHistory)
      throw Error('Failed to update the streak history', { cause: error })
    }

    if (shouldCelebrateStreak(currentStreak)) {
      celebrateStreak(currentStreak)
    }

    if (shouldAwardAnchor(currentStreak)) {
      awardAnchor()
    }
  }

  /**
   * Resets streak history locally and queues the reset for cloud
   * synchronization.
   *
   * The reset timestamp is persisted before obsolete history is
   * removed so the operation can be recovered and retried.
   *
   * @param params - Options governing the reset.
   */
  const resetStreakHistory = async ({
    preserveLongestStreak,
  }: ResetStreakHistoryParams): Promise<void> => {
    const resetAt = new Date().toISOString()

    const updatedProfile = updateProfile((profile) => ({
      ...profile,
      streakHistoryResetAt: getLatestStreakHistoryResetAt(
        profile.streakHistoryResetAt,
        resetAt,
      ),
      longestStreak: preserveLongestStreak ? profile.longestStreak : 0,
      needsSync: true,
    }))

    const boundary = updatedProfile.streakHistoryResetAt

    setStreakHistory((prev) => getValidStreakHistory(prev, boundary))

    setLongestStreak(updatedProfile.longestStreak)

    try {
      await indexedDb.deleteStreakHistoryThrough(boundary)
    } catch (error) {
      throw Error('Failed to remove obsolete streak history', {
        cause: error,
      })
    } finally {
      void requestSync().catch(console.error)
    }
  }

  const hydrateProfile = () => {
    const profile = getProfile()

    setXp(profile.xp)
    setAnchors(profile.anchors)
    setLongestStreak(profile.longestStreak)
  }

  /**
   * Restores valid streak history from local persistence.
   *
   * Entries invalidated by the most recent reset are excluded.
   */
  const hydrateStreakHistory = async (): Promise<void> => {
    const history = await indexedDb.getStreakHistory()
    const { streakHistoryResetAt } = getProfile()

    setStreakHistory(getValidStreakHistory(history, streakHistoryResetAt))
  }

  useEffect(() => {
    const hydrate = async () => {
      try {
        hydrateProfile()
        hydrateStreakHistory()

        await requestSync()

        // hydrate again should any changes be downloaded on sync
        hydrateProfile()
        hydrateStreakHistory()
      } finally {
        setIsLoading(false)
      }
    }

    hydrate()
  }, [])

  useEffect(() => {
    const listener = () => {
      hydrateProfile()
      hydrateStreakHistory()
    }

    const unsubscribe = subscribeToSync(listener)

    return unsubscribe
  }, [])

  return {
    xp,
    anchors,
    awardXp,
    isLoading,
    awardAnchor,
    spendAnchor,
    streakHistory,
    longestStreak,
    dismissAchievement,
    resetStreakHistory,
    recordStreakOutcome,
    currentAchievement: achievements[0] ?? null,
  }
}
