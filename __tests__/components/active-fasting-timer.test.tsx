import ActiveFastingTimer from '@/components/active-fasting-timer'
import { xpRewards } from '@/constants/gamification'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React from 'react'
import { toast } from 'sonner'

const mockUpdateSessionStartedAt = jest.fn()
const mockAwardAnchor = jest.fn()
const mockAwardXp = jest.fn()
const mockSpendAnchor = jest.fn()
const mockStartAnchoredSession = jest.fn()
const mockRecordStreakOutcome = jest.fn().mockResolvedValue(undefined)
const mockSetShowSuccessfulFastDialog = jest.fn()
const mockEndFasting = jest.fn().mockResolvedValue(undefined)
const mockStartFasting = jest.fn().mockResolvedValue(undefined)

jest.mock('sonner')

jest.mock('@number-flow/react', () => {
  return {
    __esModule: true,
    default: ({ value, suffix }: { value: number; suffix?: string }) =>
      React.createElement('span', null, `${value}${suffix ?? ''}`),

    NumberFlowGroup: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  }
})

jest.mock('@/components/edit-session-started-at-dialog', () => ({
  __esModule: true,
  default: ({
    children,
    onSave,
  }: {
    children: React.ReactNode
    onSave: (date: Date) => void
  }) => (
    <div>
      {children}

      <button
        type='button'
        onClick={() => onSave(new Date('2026-01-01T10:00:00.000Z'))}
      >
        Mock Update Session
      </button>
    </div>
  ),
}))

jest.mock('@/providers/gamification-provider', () => ({
  useGamificationContext: () => ({
    streakHistory: [],
  }),
}))

jest.mock('@/providers/fasting-provider', () => ({
  useFastingContext: () => ({
    session: {},
  }),
}))

const renderComponent = (
  props: Partial<React.ComponentProps<typeof ActiveFastingTimer>> = {},
) => {
  render(
    <ActiveFastingTimer
      anchors={0}
      fasts={[]}
      planId='16:8'
      endFasting={mockEndFasting}
      startFasting={mockStartFasting}
      updateSessionStartedAt={mockUpdateSessionStartedAt}
      awardAnchor={mockAwardAnchor}
      awardXp={mockAwardXp}
      spendAnchor={mockSpendAnchor}
      recordStreakOutcome={mockRecordStreakOutcome}
      startAnchoredSession={mockStartAnchoredSession}
      showSuccessfulFastDialog={false}
      setShowSuccessfulFastDialog={mockSetShowSuccessfulFastDialog}
      session={{
        status: 'fasting',
        startedAt: new Date().toISOString(),
        isAnchored: false,
      }}
      {...props}
    />,
  )

  return {
    user: userEvent.setup({
      advanceTimers: jest.advanceTimersByTime,
    }),
  }
}

describe('ActiveFastingTimer', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-01-01T12:00:00Z'))
    localStorage.clear()
  })

  afterEach(() => {
    jest.clearAllTimers()
    jest.useRealTimers()
  })

  describe('rendering', () => {
    it('renders the title', () => {
      renderComponent()

      expect(screen.getByText('Fasting timer')).toBeInTheDocument()
    })

    it('renders fasting status', () => {
      renderComponent()

      expect(screen.getByText(/^Fasting$/)).toBeInTheDocument()
    })

    it('renders eating status', () => {
      renderComponent({
        session: {
          status: 'eating',
          startedAt: new Date().toISOString(),
          isAnchored: false,
        },
      })

      expect(screen.getByText(/^Eating$/)).toBeInTheDocument()
    })

    it('renders progress bar', () => {
      renderComponent()

      expect(screen.getByRole('progressbar')).toBeInTheDocument()
    })

    it('renders end fasting button when fasting', () => {
      renderComponent()

      expect(
        screen.getByRole('button', { name: /end fasting/i }),
      ).toBeInTheDocument()
    })

    it('renders start fasting button when eating', () => {
      renderComponent({
        session: {
          status: 'eating',
          startedAt: new Date().toISOString(),
          isAnchored: false,
        },
      })

      expect(
        screen.getByRole('button', { name: /start fasting/i }),
      ).toBeInTheDocument()
    })

    it('renders started section', () => {
      renderComponent()

      expect(screen.getByText('Started')).toBeInTheDocument()
    })

    it('renders ends section', () => {
      renderComponent()

      expect(screen.getByText('Ends')).toBeInTheDocument()
    })
  })

  describe('timer', () => {
    it('renders countdown timer', () => {
      jest.setSystemTime(new Date('2026-01-01T12:00:00Z'))

      renderComponent({
        session: {
          status: 'fasting',
          startedAt: '2026-01-01T12:00:00Z',
          isAnchored: false,
        },
      })

      expect(screen.getByLabelText('fasting-timer')).toHaveTextContent(
        '16:00:00',
      )
    })

    it('updates the countdown timer every second', () => {
      jest.setSystemTime(new Date('2026-01-01T12:00:00Z'))

      renderComponent({
        session: {
          status: 'fasting',
          startedAt: '2026-01-01T12:00:00Z',
          isAnchored: false,
        },
      })

      act(() => {
        jest.advanceTimersByTime(1000)
      })

      expect(screen.getByLabelText('fasting-timer')).toHaveTextContent(
        '15:59:59',
      )

      act(() => {
        jest.advanceTimersByTime(1000)
      })

      expect(screen.getByLabelText('fasting-timer')).toHaveTextContent(
        '15:59:58',
      )
    })

    it('renders elapsed time', () => {
      jest.setSystemTime(new Date('2026-01-01T13:00:00Z'))

      renderComponent({
        session: {
          status: 'fasting',
          startedAt: '2026-01-01T12:00:00Z',
          isAnchored: false,
        },
      })

      expect(screen.getByLabelText('elapsed-time')).toHaveTextContent(
        '01:00:00',
      )
    })

    it('renders elapsed time correctly when session length has exceeded', () => {
      jest.setSystemTime(new Date('2026-01-02T12:00:00Z'))

      renderComponent({
        planId: '16:8',
        session: {
          status: 'fasting',
          startedAt: '2026-01-01T12:00:00Z',
          isAnchored: false,
        },
      })

      expect(screen.getByLabelText('elapsed-time')).toHaveTextContent(
        '24:00:00',
      )
    })

    it('shows elapsed overtime when session has exceeded its duration', () => {
      jest.setSystemTime(new Date('2026-01-02T05:00:00Z'))

      renderComponent({
        session: {
          status: 'fasting',
          startedAt: '2026-01-01T12:00:00Z',
          isAnchored: false,
        },
      })

      expect(screen.getByLabelText('fasting-timer')).toHaveTextContent(
        '+01:00:00',
      )
    })

    it('shows goal reached label when session duration has been exceeded', () => {
      jest.setSystemTime(new Date('2026-01-02T05:00:00Z'))

      renderComponent({
        session: {
          status: 'fasting',
          startedAt: '2026-01-01T12:00:00Z',
          isAnchored: false,
        },
      })

      expect(screen.getByText('Goal reached at')).toBeInTheDocument()
    })
  })

  describe('session change confirmation', () => {
    it('opens confirmation dialog', async () => {
      const { user } = renderComponent()

      await user.click(screen.getByRole('button', { name: /end fasting/i }))

      await waitFor(() => {
        expect(screen.getByRole('alertdialog')).toBeInTheDocument()
      })
    })

    it('shows remaining time in confirmation dialog', async () => {
      jest.setSystemTime(new Date('2026-01-01T12:00:00Z'))

      const { user } = renderComponent({
        session: {
          status: 'fasting',
          startedAt: '2026-01-01T12:00:00Z',
          isAnchored: false,
        },
      })

      await user.click(screen.getByRole('button', { name: /end fasting/i }))

      expect(screen.getByText(/16:00:00 remaining/i)).toBeInTheDocument()
    })
  })

  describe('ending a fast', () => {
    it('records a missed outcome when ending a fast before reaching the goal', async () => {
      const { user } = renderComponent()

      await user.click(screen.getByRole('button', { name: /end fasting/i }))
      await user.click(screen.getByRole('button', { name: /end fasting/i }))

      expect(mockEndFasting).toHaveBeenCalledTimes(1)

      expect(mockAwardXp).toHaveBeenCalledWith(xpRewards.missedFast)

      expect(mockRecordStreakOutcome).toHaveBeenCalledTimes(1)
      expect(mockRecordStreakOutcome).toHaveBeenCalledWith({
        date: expect.any(Date),
        status: 'missed',
      })

      expect(mockSetShowSuccessfulFastDialog).not.toHaveBeenCalled()
    })

    it('awards completed fast XP when the fasting goal has been reached', async () => {
      jest.setSystemTime(new Date('2026-01-02T05:00:00Z'))

      const { user } = renderComponent({
        session: {
          status: 'fasting',
          startedAt: '2026-01-01T12:00:00Z',
          isAnchored: false,
        },
      })

      await user.click(screen.getByRole('button', { name: /end fasting/i }))
      await user.click(screen.getByRole('button', { name: /end fasting/i }))

      expect(mockAwardXp).toHaveBeenCalledWith(xpRewards.completedFast)
    })

    it('records a completed outcome when ending a successful fast', async () => {
      jest.setSystemTime(new Date('2026-01-02T05:00:00Z'))

      const { user } = renderComponent({
        session: {
          status: 'fasting',
          startedAt: '2026-01-01T12:00:00Z',
          isAnchored: false,
        },
      })

      await user.click(screen.getByRole('button', { name: /end fasting/i }))
      await user.click(screen.getByRole('button', { name: /end fasting/i }))

      expect(mockRecordStreakOutcome).toHaveBeenCalledTimes(1)
      expect(mockRecordStreakOutcome).toHaveBeenCalledWith({
        date: expect.any(Date),
        status: 'completed',
      })
    })

    it('opens the successful fast dialog after completing a fast', async () => {
      jest.setSystemTime(new Date('2026-01-02T05:00:00Z'))

      const { user } = renderComponent({
        session: {
          status: 'fasting',
          startedAt: '2026-01-01T12:00:00Z',
          isAnchored: false,
        },
      })

      await user.click(screen.getByRole('button', { name: /end fasting/i }))
      await user.click(screen.getByRole('button', { name: /end fasting/i }))

      expect(mockSetShowSuccessfulFastDialog).toHaveBeenCalledWith(true)
    })

    it('records the same ending timestamp in fasting and streak history', async () => {
      const { user } = renderComponent()

      await user.click(screen.getByRole('button', { name: /end fasting/i }))
      await user.click(screen.getByRole('button', { name: /end fasting/i }))

      const [endedAt] = mockEndFasting.mock.calls[0]

      expect(endedAt).toBeInstanceOf(Date)

      expect(mockRecordStreakOutcome).toHaveBeenCalledWith({
        date: endedAt,
        status: 'missed',
      })
    })

    it('shows error toast when ending a fast fails', async () => {
      mockEndFasting.mockRejectedValueOnce(new Error('Boom'))

      const { user } = renderComponent()

      await user.click(screen.getByRole('button', { name: /end fasting/i }))
      await user.click(screen.getByRole('button', { name: /end fasting/i }))

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Boom')
      })
    })
  })

  describe('starting a fast', () => {
    it('starts a fast without recording a streak outcome when ending an eating session', async () => {
      const { user } = renderComponent({
        session: {
          status: 'eating',
          startedAt: new Date().toISOString(),
          isAnchored: false,
        },
      })

      await user.click(screen.getByRole('button', { name: /start fasting/i }))
      await user.click(screen.getByRole('button', { name: /start fasting/i }))

      expect(mockStartFasting).toHaveBeenCalledTimes(1)
      expect(mockRecordStreakOutcome).not.toHaveBeenCalled()
      expect(mockAwardXp).not.toHaveBeenCalled()
      expect(mockAwardAnchor).not.toHaveBeenCalled()
    })

    it('shows success toast when starting a fast', async () => {
      const { user } = renderComponent({
        session: {
          status: 'eating',
          startedAt: new Date().toISOString(),
          isAnchored: false,
        },
      })

      await user.click(screen.getByRole('button', { name: /start fasting/i }))
      await user.click(screen.getByRole('button', { name: /start fasting/i }))

      expect(toast.success).toHaveBeenCalledWith('Fast started')
    })

    it('shows error toast when starting a fast fails', async () => {
      mockStartFasting.mockRejectedValueOnce(new Error('Boom'))

      const { user } = renderComponent({
        session: {
          status: 'eating',
          startedAt: new Date().toISOString(),
          isAnchored: false,
        },
      })

      await user.click(screen.getByRole('button', { name: /start fasting/i }))
      await user.click(screen.getByRole('button', { name: /start fasting/i }))

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Boom')
      })
    })
  })

  describe('anchored sessions', () => {
    it('starts an anchored fast and spends an Anchor', async () => {
      const { user } = renderComponent({
        anchors: 1,
      })

      await user.click(screen.getByRole('button', { name: /use anchor/i }))
      await user.click(screen.getByRole('button', { name: /use anchor/i }))

      expect(mockStartAnchoredSession).toHaveBeenCalledTimes(1)
      expect(mockSpendAnchor).toHaveBeenCalledTimes(1)
      expect(mockAwardXp).toHaveBeenCalledWith(xpRewards.startedAnchoredFast)
      expect(mockRecordStreakOutcome).not.toHaveBeenCalled()
    })

    it('records an anchored outcome and starts a new fast when ending an anchored fast', async () => {
      const { user } = renderComponent({
        session: {
          status: 'fasting',
          startedAt: new Date().toISOString(),
          isAnchored: true,
        },
      })

      await user.click(screen.getByRole('button', { name: /start fasting/i }))
      await user.click(screen.getByRole('button', { name: /start fasting/i }))

      expect(mockStartFasting).toHaveBeenCalledTimes(1)
      expect(mockEndFasting).not.toHaveBeenCalled()

      expect(mockAwardXp).toHaveBeenCalledWith(xpRewards.completedAnchoredFast)

      expect(mockRecordStreakOutcome).toHaveBeenCalledTimes(1)
      expect(mockRecordStreakOutcome).toHaveBeenCalledWith({
        date: expect.any(Date),
        status: 'anchored',
      })
    })
  })

  describe('editing a session', () => {
    it('updates the session started at', async () => {
      const { user } = renderComponent()

      await user.click(
        screen.getByRole('button', {
          name: /mock update session/i,
        }),
      )

      expect(mockUpdateSessionStartedAt).toHaveBeenCalledWith(
        new Date('2026-01-01T10:00:00.000Z'),
      )
    })

    it('shows a success toast when updating the session', async () => {
      const { user } = renderComponent()

      await user.click(
        screen.getByRole('button', {
          name: /mock update session/i,
        }),
      )

      expect(toast.success).toHaveBeenCalledWith('Session updated')
    })
  })
})
