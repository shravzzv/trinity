import { renderHook, act, waitFor } from '@testing-library/react'
import { useGamification } from '@/hooks/use-gamification'
import { INITIAL_ANCHORS } from '@/constants/gamification'
import * as indexedDb from '@/lib/indexed-db'
import { updateProfile } from '@/lib/profile'

jest.mock('@/lib/sync', () => ({
  requestSync: jest.fn().mockResolvedValue(undefined),
  subscribeToSync: jest.fn().mockReturnValue(jest.fn()),
}))

jest.mock('@/lib/indexed-db', () => ({
  getStreakHistory: jest.fn().mockResolvedValue([]),
  addStreakHistoryItem: jest.fn().mockResolvedValue(undefined),
  emptyStreakHistory: jest.fn().mockResolvedValue(undefined),
  deleteStreakHistoryThrough: jest.fn().mockResolvedValue(undefined),
}))

describe('useGamification', () => {
  let consoleErrorSpy: jest.SpyInstance

  beforeEach(() => {
    localStorage.clear()
    jest.restoreAllMocks()
    jest.clearAllMocks()

    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  describe('initial state', () => {
    it('initializes with default values', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false)
      })

      expect(result.current.xp).toBe(0)
      expect(result.current.streakHistory).toEqual([])
      expect(result.current.anchors).toBe(INITIAL_ANCHORS)
    })
  })

  describe('XP', () => {
    it('awards XP', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      act(() => {
        result.current.awardXp(25)
      })

      expect(result.current.xp).toBe(25)
    })

    it('accumulates XP', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      act(() => {
        result.current.awardXp(10)
        result.current.awardXp(5)
      })

      expect(result.current.xp).toBe(15)
    })
  })

  describe('streak', () => {
    it('records a streak outcome', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      const date = new Date('2026-11-11T10:00:00.000Z')

      await act(async () => {
        await result.current.recordStreakOutcome({
          date,
          status: 'completed',
        })
      })

      expect(result.current.streakHistory).toEqual([
        {
          id: expect.any(String),
          date,
          status: 'completed',
          needsSync: true,
        },
      ])
    })

    it('does not record an obsolete streak outcome', async () => {
      updateProfile((profile) => ({
        ...profile,
        streakHistoryResetAt: '2026-11-12T12:00:00.000Z',
      }))

      const { result } = renderHook(() => useGamification())

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false)
      })

      await act(async () => {
        await result.current.recordStreakOutcome({
          date: new Date('2026-11-11T10:00:00.000Z'),
          status: 'completed',
        })
      })

      expect(result.current.streakHistory).toEqual([])
      expect(result.current.longestStreak).toBe(0)
      expect(indexedDb.addStreakHistoryItem).not.toHaveBeenCalled()
    })

    it('preserves previously recorded streak outcomes', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      const firstDate = new Date('2026-11-11T10:00:00.000Z')
      const secondDate = new Date('2026-11-12T10:00:00.000Z')

      await act(async () => {
        await result.current.recordStreakOutcome({
          date: firstDate,
          status: 'completed',
        })
      })

      await act(async () => {
        await result.current.recordStreakOutcome({
          date: secondDate,
          status: 'missed',
        })
      })

      expect(result.current.streakHistory).toEqual([
        {
          id: expect.any(String),
          date: firstDate,
          status: 'completed',
          needsSync: true,
        },
        {
          id: expect.any(String),
          date: secondDate,
          status: 'missed',
          needsSync: true,
        },
      ])
    })

    it('persists recorded streak outcomes locally', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      await act(async () => {
        await result.current.recordStreakOutcome({
          date: new Date('2026-11-11T10:00:00.000Z'),
          status: 'completed',
        })
      })

      expect(indexedDb.addStreakHistoryItem).toHaveBeenCalledWith(
        result.current.streakHistory[0],
      )
    })

    it('resets the streak history', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      await act(async () => {
        await result.current.recordStreakOutcome({
          date: new Date('2026-11-11T10:00:00.000Z'),
          status: 'completed',
        })
      })

      expect(result.current.streakHistory).toHaveLength(1)

      await act(async () => {
        await result.current.resetStreakHistory({
          preserveLongestStreak: false,
        })
      })

      expect(result.current.streakHistory).toEqual([])
      expect(indexedDb.deleteStreakHistoryThrough).toHaveBeenCalled()
    })
  })

  describe('anchors', () => {
    it('awards an Anchor', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      act(() => {
        result.current.awardAnchor()
      })

      expect(result.current.anchors).toBe(INITIAL_ANCHORS + 1)
    })

    it('spends an Anchor', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      act(() => {
        result.current.spendAnchor()
      })

      expect(result.current.anchors).toBe(Math.max(INITIAL_ANCHORS - 1, 0))
    })

    it('does not spend an Anchor when none are available', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      act(() => {
        result.current.spendAnchor()
        result.current.spendAnchor()
      })

      expect(result.current.anchors).toBe(0)
    })
  })

  describe('achievements', () => {
    it('has no current achievement initially', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      expect(result.current.currentAchievement).toBeNull()
    })

    it('queues a level achievement when reaching a new level', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      act(() => {
        result.current.awardXp(100)
      })

      expect(result.current.currentAchievement).toEqual({
        type: 'level',
        title: 'Level 1 reached!',
        description: `Congratulations! You earned 1 Anchor as a reward for leveling up. Keep going!`,
      })
    })

    it('does not queue a level achievement when staying within the same level', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      act(() => {
        result.current.awardXp(25)
      })

      expect(result.current.currentAchievement).toBeNull()
    })

    it('queues a streak achievement when reaching a streak milestone', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      for (let i = 0; i < 7; i++) {
        await act(async () => {
          await result.current.recordStreakOutcome({
            date: new Date(2026, 10, i + 1, 10),
            status: 'completed',
          })
        })
      }

      expect(result.current.currentAchievement?.type).toBe('anchor')

      act(() => {
        result.current.dismissAchievement()
      })

      expect(result.current.currentAchievement).toEqual({
        type: 'streak',
        title: '7 day streak!',
        description: 'Your consistency is paying off. Keep the momentum going!',
      })
    })

    it('does not queue a streak achievement before reaching a milestone', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      for (let i = 0; i < 5; i++) {
        await act(async () => {
          await result.current.recordStreakOutcome({
            date: new Date(2026, 10, i + 1, 10),
            status: 'completed',
          })
        })
      }

      expect(result.current.currentAchievement).toBeNull()
    })

    it('awards an Anchor when reaching an Anchor reward milestone', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      for (let i = 0; i < 6; i++) {
        await act(async () => {
          await result.current.recordStreakOutcome({
            date: new Date(2026, 10, i + 1, 10),
            status: 'completed',
          })
        })
      }

      expect(result.current.anchors).toBe(INITIAL_ANCHORS + 1)

      expect(result.current.currentAchievement).toEqual({
        type: 'anchor',
        title: 'Anchor earned!',
        description:
          'Congratulations, you earned an Anchor by maintaining your fasting streak!',
      })
    })

    it('does not award an Anchor before reaching a reward milestone', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      for (let i = 0; i < 5; i++) {
        await act(async () => {
          await result.current.recordStreakOutcome({
            date: new Date(2026, 10, i + 1, 10),
            status: 'completed',
          })
        })
      }

      expect(result.current.anchors).toBe(INITIAL_ANCHORS)
    })

    it('dismisses the current achievement', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      act(() => {
        result.current.awardAnchor()
      })

      expect(result.current.currentAchievement).not.toBeNull()

      act(() => {
        result.current.dismissAchievement()
      })

      expect(result.current.currentAchievement).toBeNull()
    })

    it('shows queued achievements in the order they were earned', async () => {
      const { result } = renderHook(() => useGamification())

      await waitFor(() => expect(result.current.isLoading).toBe(false))

      act(() => {
        result.current.awardAnchor()
        result.current.awardXp(100)
      })

      expect(result.current.currentAchievement?.type).toBe('anchor')

      act(() => {
        result.current.dismissAchievement()
      })

      expect(result.current.currentAchievement?.type).toBe('level')
    })
  })
})
