import { ANCHOR_STREAK_REQUIREMENT } from '@/constants/gamification'
import {
  getLevelForXp,
  getLevelProgress,
  getLongestStreak,
  getStreakCalendarDates,
  getCurrentStreak,
  getStreakStatus,
  shouldAwardAnchor,
  shouldCelebrateStreak,
  getLatestStreakHistoryResetAt,
  isStreakHistoryItemObsolete,
  getValidStreakHistory,
} from '@/lib/gamification'
import { createStreakHistoryItem } from '@/lib/test-helpers'
import type { Fast } from '@/types/fasting'
import type { StreakStatus } from '@/types/gamification'

describe('getStreakStatus', () => {
  it('returns anchored when an Anchor was used', () => {
    expect(
      getStreakStatus({
        planId: '23:1',
        startedAt: new Date('2026-01-01T00:00:00Z'),
        endedAt: new Date('2026-01-01T01:00:00Z'),
        isAnchored: true,
      }),
    ).toBe('anchored')
  })

  it('returns completed when the fast reaches the required duration', () => {
    expect(
      getStreakStatus({
        planId: '16:8',
        startedAt: new Date('2026-01-01T00:00:00Z'),
        endedAt: new Date('2026-01-01T16:00:00Z'),
        isAnchored: false,
      }),
    ).toBe('completed')
  })

  it('returns completed when the fast exceeds the required duration', () => {
    expect(
      getStreakStatus({
        planId: '16:8',
        startedAt: new Date('2026-01-01T00:00:00Z'),
        endedAt: new Date('2026-01-01T18:00:00Z'),
        isAnchored: false,
      }),
    ).toBe('completed')
  })

  it('returns missed when the fast ends before the required duration', () => {
    expect(
      getStreakStatus({
        planId: '16:8',
        startedAt: new Date('2026-01-01T00:00:00Z'),
        endedAt: new Date('2026-01-01T15:59:59Z'),
        isAnchored: false,
      }),
    ).toBe('missed')
  })

  it('returns anchored even if the fast ended early', () => {
    expect(
      getStreakStatus({
        planId: '16:8',
        startedAt: new Date('2026-01-01T00:00:00Z'),
        endedAt: new Date('2026-01-01T01:00:00Z'),
        isAnchored: true,
      }),
    ).toBe('anchored')
  })
})

describe('getLevelForXp', () => {
  it('returns level 0 for 0 XP', () => {
    expect(getLevelForXp(0)).toBe(0)
  })

  it('returns level 0 for XP below the first threshold', () => {
    expect(getLevelForXp(99)).toBe(0)
  })

  it('returns level 1 at the first threshold', () => {
    expect(getLevelForXp(100)).toBe(1)
  })

  it('returns the highest unlocked level between thresholds', () => {
    expect(getLevelForXp(249)).toBe(1)
    expect(getLevelForXp(250)).toBe(2)

    expect(getLevelForXp(449)).toBe(2)
    expect(getLevelForXp(450)).toBe(3)

    expect(getLevelForXp(699)).toBe(3)
    expect(getLevelForXp(700)).toBe(4)
  })

  it('returns the highest configured level at the final threshold', () => {
    expect(getLevelForXp(1000)).toBe(5)
  })

  it('returns the highest configured level for XP beyond the final threshold', () => {
    expect(getLevelForXp(1500)).toBe(5)
    expect(getLevelForXp(Number.MAX_SAFE_INTEGER)).toBe(5)
  })

  it('returns 0 for an invalid Xp', () => {
    expect(getLevelForXp(-Infinity)).toBe(0)
  })
})

describe('getLongestStreak', () => {
  const createFast = ({
    streakStatus,
  }: {
    streakStatus: StreakStatus
  }): Fast => ({
    id: crypto.randomUUID(),
    planId: '16:8',
    startedAt: '2026-07-01T00:00:00.000Z',
    endedAt: '2026-07-01T16:00:00.000Z',
    streakStatus,
    needsSync: false,
    updatedAt: new Date().toISOString(),
  })

  it('returns 0 when there are no fasts', () => {
    expect(getLongestStreak([])).toBe(0)
  })

  it('returns the length of a streak of completed fasts', () => {
    expect(
      getLongestStreak([
        createFast({ streakStatus: 'completed' }),
        createFast({ streakStatus: 'completed' }),
        createFast({ streakStatus: 'completed' }),
      ]),
    ).toBe(3)
  })

  it('counts anchored fasts as part of a streak', () => {
    expect(
      getLongestStreak([
        createFast({ streakStatus: 'completed' }),
        createFast({ streakStatus: 'anchored' }),
        createFast({ streakStatus: 'completed' }),
      ]),
    ).toBe(3)
  })

  it('resets the current streak after a missed fast', () => {
    expect(
      getLongestStreak([
        createFast({ streakStatus: 'completed' }),
        createFast({ streakStatus: 'completed' }),
        createFast({ streakStatus: 'missed' }),
        createFast({ streakStatus: 'completed' }),
      ]),
    ).toBe(2)
  })

  it('returns the longest streak when multiple streaks exist', () => {
    expect(
      getLongestStreak([
        createFast({ streakStatus: 'completed' }),
        createFast({ streakStatus: 'missed' }),
        createFast({ streakStatus: 'completed' }),
        createFast({ streakStatus: 'anchored' }),
        createFast({ streakStatus: 'completed' }),
        createFast({ streakStatus: 'missed' }),
        createFast({ streakStatus: 'completed' }),
      ]),
    ).toBe(3)
  })

  it('returns 0 when all fasts are missed', () => {
    expect(
      getLongestStreak([
        createFast({ streakStatus: 'missed' }),
        createFast({ streakStatus: 'missed' }),
      ]),
    ).toBe(0)
  })
})

describe('getLevelProgress', () => {
  it('returns level 0 progress for a new user', () => {
    expect(getLevelProgress(0)).toEqual({
      currentLevel: 0,
      nextLevel: 1,
      progress: 0,
      xpRemaining: 100,
    })
  })

  it('calculates progress within level 0', () => {
    expect(getLevelProgress(50)).toEqual({
      currentLevel: 0,
      nextLevel: 1,
      progress: 50,
      xpRemaining: 50,
    })
  })

  it('returns 0% progress immediately after leveling up', () => {
    expect(getLevelProgress(100)).toEqual({
      currentLevel: 1,
      nextLevel: 2,
      progress: 0,
      xpRemaining: 150,
    })
  })

  it('calculates progress within an intermediate level', () => {
    expect(getLevelProgress(175)).toEqual({
      currentLevel: 1,
      nextLevel: 2,
      progress: 50,
      xpRemaining: 75,
    })
  })

  it('returns 100% progress at the maximum level', () => {
    expect(getLevelProgress(1000)).toEqual({
      currentLevel: 5,
      nextLevel: 5,
      progress: 100,
      xpRemaining: 0,
    })
  })

  it('returns 100% progress when XP exceeds the maximum level', () => {
    expect(getLevelProgress(5000)).toEqual({
      currentLevel: 5,
      nextLevel: 5,
      progress: 100,
      xpRemaining: 0,
    })
  })
})

describe('shouldAwardAnchor', () => {
  it('does not award an Anchor for a streak of zero', () => {
    expect(shouldAwardAnchor(0)).toBe(false)
  })

  it('does not award an Anchor before reaching the requirement', () => {
    expect(shouldAwardAnchor(ANCHOR_STREAK_REQUIREMENT - 1)).toBe(false)
  })

  it('awards an Anchor when the requirement is reached', () => {
    expect(shouldAwardAnchor(ANCHOR_STREAK_REQUIREMENT)).toBe(true)
  })

  it('does not award an Anchor between milestones', () => {
    expect(shouldAwardAnchor(ANCHOR_STREAK_REQUIREMENT + 1)).toBe(false)
  })

  it('awards an Anchor at subsequent multiples of the requirement', () => {
    expect(shouldAwardAnchor(ANCHOR_STREAK_REQUIREMENT * 2)).toBe(true)
    expect(shouldAwardAnchor(ANCHOR_STREAK_REQUIREMENT * 3)).toBe(true)
  })
})

describe('shouldCelebrateStreak', () => {
  it('celebrates a 7 day streak', () => {
    expect(shouldCelebrateStreak(7)).toBe(true)
  })

  it('celebrates a 25 day streak', () => {
    expect(shouldCelebrateStreak(25)).toBe(true)
  })

  it('celebrates a 50 day streak', () => {
    expect(shouldCelebrateStreak(50)).toBe(true)
  })

  it('celebrates every 100 day milestone', () => {
    expect(shouldCelebrateStreak(100)).toBe(true)
    expect(shouldCelebrateStreak(200)).toBe(true)
    expect(shouldCelebrateStreak(300)).toBe(true)
    expect(shouldCelebrateStreak(1000)).toBe(true)
  })

  it('does not celebrate non-milestone streaks', () => {
    expect(shouldCelebrateStreak(0)).toBe(false)
    expect(shouldCelebrateStreak(1)).toBe(false)
    expect(shouldCelebrateStreak(6)).toBe(false)
    expect(shouldCelebrateStreak(8)).toBe(false)
    expect(shouldCelebrateStreak(24)).toBe(false)
    expect(shouldCelebrateStreak(26)).toBe(false)
    expect(shouldCelebrateStreak(49)).toBe(false)
    expect(shouldCelebrateStreak(51)).toBe(false)
    expect(shouldCelebrateStreak(99)).toBe(false)
    expect(shouldCelebrateStreak(101)).toBe(false)
    expect(shouldCelebrateStreak(150)).toBe(false)
    expect(shouldCelebrateStreak(299)).toBe(false)
  })
})

describe('getCurrentStreak', () => {
  it('should return 0 when streak history is empty', () => {
    expect(getCurrentStreak([])).toBe(0)
  })

  it('should return 1 after the first completed fast', () => {
    const history = [createStreakHistoryItem()]

    expect(getCurrentStreak(history)).toBe(1)
  })

  it('should return 10 after 10 consecutive completed fasts', () => {
    const history = Array.from({ length: 10 }, () => createStreakHistoryItem())

    expect(getCurrentStreak(history)).toBe(10)
  })

  it('should reset the current streak to 0 after a missed fast', () => {
    const history = [
      createStreakHistoryItem({
        date: new Date('2026-11-01'),
      }),
      createStreakHistoryItem({
        date: new Date('2026-11-02'),
        status: 'missed',
      }),
    ]

    expect(getCurrentStreak(history)).toBe(0)
  })

  it('should count only consecutive outcomes after the most recent missed fast', () => {
    const history = [
      ...Array.from({ length: 10 }, (_, i) =>
        createStreakHistoryItem({
          date: new Date(Date.UTC(2026, 10, i + 1)),
        }),
      ),
      createStreakHistoryItem({
        date: new Date('2026-11-11'),
        status: 'missed',
      }),
      ...Array.from({ length: 5 }, (_, i) =>
        createStreakHistoryItem({
          date: new Date(Date.UTC(2026, 10, i + 12)),
        }),
      ),
    ]

    expect(getCurrentStreak(history)).toBe(5)
  })

  it('should increment the current streak for an anchored fast', () => {
    const history = [
      createStreakHistoryItem({ status: 'completed' }),
      createStreakHistoryItem({ status: 'anchored' }),
      createStreakHistoryItem({ status: 'completed' }),
    ]

    expect(getCurrentStreak(history)).toBe(3)
  })

  it('should calculate the current streak in chronological order', () => {
    const history = [
      createStreakHistoryItem({
        date: new Date('2026-11-11'),
      }),
      createStreakHistoryItem({
        date: new Date('2026-11-09'),
        status: 'missed',
      }),
      createStreakHistoryItem({
        date: new Date('2026-11-10'),
      }),
    ]

    expect(getCurrentStreak(history)).toBe(2)
  })

  it('should not require consecutive calendar days', () => {
    const history = [
      createStreakHistoryItem({
        date: new Date('2026-11-01'),
      }),
      createStreakHistoryItem({
        date: new Date('2026-11-05'),
      }),
      createStreakHistoryItem({
        date: new Date('2026-11-11'),
      }),
    ]

    expect(getCurrentStreak(history)).toBe(3)
  })

  it('should process multiple outcomes on the same day chronologically', () => {
    const history = [
      createStreakHistoryItem({
        date: new Date('2026-11-11T12:00:00Z'),
        status: 'missed',
      }),
      createStreakHistoryItem({
        date: new Date('2026-11-11T10:00:00Z'),
      }),
    ]

    expect(getCurrentStreak(history)).toBe(0)
  })

  it('should not mutate the supplied streak history', () => {
    const history = [
      createStreakHistoryItem({
        date: new Date('2026-11-11'),
      }),
      createStreakHistoryItem({
        date: new Date('2026-11-09'),
      }),
    ]

    const originalHistory = [...history]

    getCurrentStreak(history)

    expect(history).toEqual(originalHistory)
  })
})

describe('getStreakCalendarDates', () => {
  it('should return empty arrays when history is empty', () => {
    const { missed, anchored, completed } = getStreakCalendarDates([])

    expect(missed).toEqual([])
    expect(anchored).toEqual([])
    expect(completed).toEqual([])
  })

  it('should group dates by their recorded status', () => {
    const history = [
      createStreakHistoryItem({
        date: new Date('2026-11-09T10:00:00.000Z'),
        status: 'completed',
      }),
      createStreakHistoryItem({
        date: new Date('2026-11-10T10:00:00.000Z'),
        status: 'missed',
      }),
      createStreakHistoryItem({
        date: new Date('2026-11-11T10:00:00.000Z'),
        status: 'anchored',
      }),
    ]

    const { missed, anchored, completed } = getStreakCalendarDates(history)

    expect(missed).toEqual([history[1].date])
    expect(anchored).toEqual([history[2].date])
    expect(completed).toEqual([history[0].date])
  })

  it('should represent each calendar day at most once', () => {
    const history = [
      createStreakHistoryItem({}),
      createStreakHistoryItem({}),
      createStreakHistoryItem({}),
    ]

    const { completed, anchored, missed } = getStreakCalendarDates(history)

    expect(completed.length).toBe(1)
    expect(missed).toEqual([])
    expect(anchored).toEqual([])
  })

  it('should follow the completed > anchored > missed prority of statues when multiples exist', () => {
    const history = [
      createStreakHistoryItem({
        status: 'completed',
      }),
      createStreakHistoryItem({
        status: 'missed',
      }),
      createStreakHistoryItem({
        status: 'anchored',
      }),
    ]

    const { missed, anchored, completed } = getStreakCalendarDates(history)

    expect(completed.length).toBe(1)
    expect(missed.length).toBe(0)
    expect(anchored.length).toBe(0)
  })

  it('should prioritize anchored over missed on the same day', () => {
    const history = [
      createStreakHistoryItem({
        date: new Date(2026, 10, 11, 8),
        status: 'missed',
      }),
      createStreakHistoryItem({
        date: new Date(2026, 10, 11, 12),
        status: 'anchored',
      }),
    ]

    const { missed, anchored, completed } = getStreakCalendarDates(history)

    expect(missed).toEqual([])
    expect(anchored).toEqual([history[1].date])
    expect(completed).toEqual([])
  })

  it('should prioritize completed regardless of input order', () => {
    const history = [
      createStreakHistoryItem({
        date: new Date(2026, 10, 11, 8),
        status: 'missed',
      }),
      createStreakHistoryItem({
        date: new Date(2026, 10, 11, 12),
        status: 'anchored',
      }),
      createStreakHistoryItem({
        date: new Date(2026, 10, 11, 18),
        status: 'completed',
      }),
    ]

    const expected = {
      missed: [],
      anchored: [],
      completed: [history[2].date],
    }

    expect(getStreakCalendarDates(history)).toEqual(expected)
    expect(getStreakCalendarDates([...history].reverse())).toEqual(expected)
  })

  it('should distinguish calendar days across months and years', () => {
    const history = [
      createStreakHistoryItem({
        date: new Date(2026, 9, 11, 10),
        status: 'completed',
      }),
      createStreakHistoryItem({
        date: new Date(2026, 10, 11, 10),
        status: 'completed',
      }),
      createStreakHistoryItem({
        date: new Date(2027, 10, 11, 10),
        status: 'completed',
      }),
    ]

    const { completed } = getStreakCalendarDates(history)

    expect(completed).toHaveLength(3)
    expect(completed).toEqual(
      expect.arrayContaining(history.map((item) => item.date)),
    )
  })

  it('should not modify the original streak history', () => {
    const history = [
      createStreakHistoryItem({
        date: new Date('2026-11-11T10:00:00.000Z'),
      }),
      createStreakHistoryItem({
        date: new Date('2026-11-09T10:00:00.000Z'),
      }),
    ]

    const originalOrder = [...history]

    getStreakCalendarDates(history)

    expect(history).toEqual(originalOrder)
  })
})

describe('getLatestStreakHistoryResetAt', () => {
  const earlier = '2026-11-10T12:00:00.000Z'
  const later = '2026-11-12T12:00:00.000Z'

  it('should return null when neither reset exists', () => {
    expect(getLatestStreakHistoryResetAt(null, null)).toBeNull()
  })

  it('should return the first timestamp when the second is null', () => {
    expect(getLatestStreakHistoryResetAt(earlier, null)).toBe(earlier)
  })

  it('should return the second timestamp when the first is null', () => {
    expect(getLatestStreakHistoryResetAt(null, later)).toBe(later)
  })

  it('should return the first timestamp when it is more recent', () => {
    expect(getLatestStreakHistoryResetAt(later, earlier)).toBe(later)
  })

  it('should return the second timestamp when it is more recent', () => {
    expect(getLatestStreakHistoryResetAt(earlier, later)).toBe(later)
  })

  it('should return the timestamp when both timestamps are equal', () => {
    expect(getLatestStreakHistoryResetAt(earlier, earlier)).toBe(earlier)
  })

  it('should compare timestamps independently of timezone offsets', () => {
    const first = '2026-11-12T13:00:00+02:00'
    const second = '2026-11-12T12:00:00Z'

    expect(getLatestStreakHistoryResetAt(first, second)).toBe(second)
  })
})

describe('isStreakHistoryItemObsolete', () => {
  const resetAt = '2026-11-12T12:00:00.000Z'

  it('should preserve an entry when no reset has occurred', () => {
    const item = createStreakHistoryItem()

    expect(isStreakHistoryItemObsolete(item, null)).toBe(false)
  })

  it('should invalidate an entry dated before the reset', () => {
    const item = createStreakHistoryItem({
      date: new Date('2026-11-12T11:00:00.000Z'),
    })

    expect(isStreakHistoryItemObsolete(item, resetAt)).toBe(true)
  })

  it('should invalidate an entry dated exactly at the reset', () => {
    const item = createStreakHistoryItem({
      date: new Date(resetAt),
    })

    expect(isStreakHistoryItemObsolete(item, resetAt)).toBe(true)
  })

  it('should preserve an entry dated after the reset', () => {
    const item = createStreakHistoryItem({
      date: new Date('2026-11-12T13:00:00.000Z'),
    })

    expect(isStreakHistoryItemObsolete(item, resetAt)).toBe(false)
  })
})

describe('getValidStreakHistory', () => {
  const resetAt = '2026-11-12T12:00:00.000Z'

  const obsoleteItem = createStreakHistoryItem({
    id: 'obsolete',
    date: new Date('2026-11-12T11:00:00.000Z'),
  })

  const boundaryItem = createStreakHistoryItem({
    id: 'boundary',
    date: new Date(resetAt),
  })

  const validItem = createStreakHistoryItem({
    id: 'valid',
    date: new Date('2026-11-12T13:00:00.000Z'),
  })

  it('should return an empty array when history is empty', () => {
    expect(getValidStreakHistory([], resetAt)).toEqual([])
  })

  it('should preserve all entries when no reset has occurred', () => {
    const history = [obsoleteItem, boundaryItem, validItem]

    expect(getValidStreakHistory(history, null)).toEqual(history)
  })

  it('should exclude entries invalidated by the reset', () => {
    const history = [obsoleteItem, boundaryItem, validItem]

    expect(getValidStreakHistory(history, resetAt)).toEqual([validItem])
  })

  it('should return an empty array when all entries are obsolete', () => {
    const history = [obsoleteItem, boundaryItem]

    expect(getValidStreakHistory(history, resetAt)).toEqual([])
  })

  it('should preserve all entries when none are obsolete', () => {
    expect(getValidStreakHistory([validItem], resetAt)).toEqual([validItem])
  })

  it('should preserve the relative order of valid entries', () => {
    const anotherValidItem = createStreakHistoryItem({
      id: 'another-valid',
      date: new Date('2026-11-12T14:00:00.000Z'),
    })

    const history = [anotherValidItem, obsoleteItem, validItem]

    expect(getValidStreakHistory(history, resetAt)).toEqual([
      anotherValidItem,
      validItem,
    ])
  })

  it('should not modify the original streak history', () => {
    const history = [obsoleteItem, boundaryItem, validItem]
    const originalHistory = [...history]

    getValidStreakHistory(history, resetAt)

    expect(history).toEqual(originalHistory)
  })
})
