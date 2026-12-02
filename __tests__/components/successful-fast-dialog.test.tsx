import SuccessfulFastDialog from '@/components/successful-fast-dialog'
import { SUCCESSFUL_FAST_STARTED_AT } from '@/constants/storage-keys'
import { xpRewards } from '@/constants/gamification'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import React from 'react'
import { createStreakHistoryItem } from '@/lib/test-helpers'

jest.mock('motion/react', () => {
  const MockMotionComponent = ({
    children,
    onAnimationComplete,
    ...props
  }: {
    children?: React.ReactNode
    onAnimationComplete?: () => void
    [key: string]: unknown
  }) => {
    React.useEffect(() => {
      onAnimationComplete?.()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    return React.createElement('div', props, children)
  }

  return {
    motion: {
      p: MockMotionComponent,
      div: MockMotionComponent,
      create: () => MockMotionComponent,
    },
  }
})

jest.mock('@number-flow/react', () => ({
  __esModule: true,

  default: ({
    value,
    suffix,
    ...props
  }: {
    value: number
    suffix?: string
    'aria-label'?: string
  }) => React.createElement('span', props, `${value}${suffix ?? ''}`),

  NumberFlowGroup: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
}))

const mockSession = {
  startedAt: '2026-11-04T05:30:00.000Z',
}

jest.mock('@/providers/fasting-provider', () => ({
  useFastingContext: () => ({
    session: mockSession,
  }),
}))

const mockStreakHistory = Array.from({ length: 8 }, (_, i) =>
  createStreakHistoryItem({
    date: new Date(2026, 9, 28 + i, 10),
    status: 'completed',
  }),
)

jest.mock('@/providers/gamification-provider', () => ({
  useGamificationContext: () => ({
    streakHistory: mockStreakHistory,
  }),
}))

const FAST_STARTED_AT = '2026-11-03T06:00:00.000Z'
const FAST_MINUTES_ANIMATION_DURATION = 30 * 30
const XP_ANIMATION_DURATION = xpRewards.completedFast * 150

const completeAnimations = () => {
  act(() => {
    jest.advanceTimersByTime(
      FAST_MINUTES_ANIMATION_DURATION + XP_ANIMATION_DURATION,
    )
  })
}

const renderComponent = (open = true, onOpenChange = jest.fn()) => {
  return render(
    <SuccessfulFastDialog open={open} onOpenChange={onOpenChange} />,
  )
}

describe('SuccessfulFastDialog', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    localStorage.clear()

    localStorage.setItem(SUCCESSFUL_FAST_STARTED_AT, FAST_STARTED_AT)
  })

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers()
    })

    jest.useRealTimers()
    jest.clearAllMocks()
  })

  describe('rendering', () => {
    it('renders the success heading, description, and icon', () => {
      renderComponent()

      expect(
        screen.getByLabelText('successful-fast-heading'),
      ).toBeInTheDocument()

      expect(
        screen.getByLabelText('successful-fast-description'),
      ).toBeInTheDocument()

      expect(screen.getByLabelText('successful-fast-icon')).toBeInTheDocument()
    })

    it('renders the fasting duration section', () => {
      renderComponent()

      expect(screen.getByText(/fasting duration/i)).toBeInTheDocument()
    })

    it('renders the XP card', () => {
      renderComponent()

      expect(screen.getByLabelText('xp-earned-card')).toBeInTheDocument()
    })

    it('renders the streak card', () => {
      renderComponent()

      expect(screen.getByLabelText('streak-card')).toBeInTheDocument()
    })
  })

  describe('fasting duration', () => {
    it('starts the counters at zero', () => {
      renderComponent()

      expect(screen.getByText('0h')).toBeInTheDocument()
      expect(screen.getByText('0m')).toBeInTheDocument()
    })

    it('calculates and displays the correct fasting duration', () => {
      renderComponent()
      completeAnimations()

      // 2026-11-03 06:00 to 2026-11-04 05:30 = 23h 30m.
      expect(screen.getByText('23h')).toBeInTheDocument()
      expect(screen.getByText('30m')).toBeInTheDocument()
    })
  })

  describe('XP animation', () => {
    it('initially displays zero XP earned', () => {
      renderComponent()

      const xpCard = screen.getByLabelText('xp-earned-card')

      expect(within(xpCard).getByText('0')).toBeInTheDocument()
    })

    it('increments to the completed-fast XP reward', () => {
      renderComponent()
      completeAnimations()

      const xpCard = screen.getByLabelText('xp-earned-card')

      expect(
        within(xpCard).getByText(String(xpRewards.completedFast)),
      ).toBeInTheDocument()
    })
  })

  describe('streak animation', () => {
    it('initially displays the previous streak', () => {
      renderComponent()

      const streakCard = screen.getByLabelText('streak-card')

      expect(within(streakCard).getByText('7')).toBeInTheDocument()
    })

    it('displays the current streak after completing the animations', () => {
      renderComponent()
      completeAnimations()

      const streakCard = screen.getByLabelText('streak-card')

      expect(within(streakCard).getByText('8')).toBeInTheDocument()
    })

    it('does not increment the displayed streak until the XP animation completes', () => {
      renderComponent()

      const streakCard = screen.getByLabelText('streak-card')

      act(() => {
        jest.advanceTimersByTime(
          FAST_MINUTES_ANIMATION_DURATION + XP_ANIMATION_DURATION - 1,
        )
      })

      expect(within(streakCard).getByText('7')).toBeInTheDocument()

      act(() => {
        jest.advanceTimersByTime(1)
      })

      expect(within(streakCard).getByText('8')).toBeInTheDocument()
    })
  })

  describe('dismissal', () => {
    it('notifies the parent when the dialog closes', () => {
      const onOpenChange = jest.fn()

      renderComponent(true, onOpenChange)

      fireEvent.click(screen.getByRole('button', { name: /close/i }))

      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('removes the successful fast timestamp when dismissed', () => {
      renderComponent()

      expect(localStorage.getItem(SUCCESSFUL_FAST_STARTED_AT)).not.toBeNull()

      fireEvent.click(screen.getByRole('button', { name: /close/i }))

      expect(localStorage.getItem(SUCCESSFUL_FAST_STARTED_AT)).toBeNull()
    })

    it('resets the counters when dismissed', () => {
      renderComponent()
      completeAnimations()

      expect(screen.getByText('23h')).toBeInTheDocument()
      expect(screen.getByText('30m')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /close/i }))

      expect(screen.getByText('0h')).toBeInTheDocument()
      expect(screen.getByText('0m')).toBeInTheDocument()
      expect(screen.getByText('0', { selector: 'span' })).toBeInTheDocument()
      expect(screen.getByText('7')).toBeInTheDocument()
    })

    it('does not remove the timestamp when initially closed', () => {
      renderComponent(false)

      expect(localStorage.getItem(SUCCESSFUL_FAST_STARTED_AT)).toBe(
        FAST_STARTED_AT,
      )
    })
  })
})
