'use client'

import type {
  Fast,
  FastingPlanId,
  FastingSession,
  PreferredFastStartTime,
} from '@/types/fasting'
import ActiveFastingTimer from './active-fasting-timer'
import InactiveFastingTimer from './inactive-fasting-timer'
import { type UseFastingResult } from '@/hooks/use-fasting'
import FastingTimerSkeleton from './skeletons/fasting-timer-skeleton'
import { IncrementStreakParams } from '@/types/gamification'

interface FastingTimerProps {
  fasts: Fast[]
  streak: number
  anchors: number
  isLoading: boolean
  resetStreak: () => void
  awardAnchor: () => void
  spendAnchor: () => void
  planId: FastingPlanId | null
  session: FastingSession | null
  startAnchoredSession: () => void
  awardXp: (amount: number) => void
  showSuccessfulFastDialog: boolean
  endFasting: (endedAt?: Date) => Promise<void>
  updatePlanId: UseFastingResult['updatePlanId']
  startFasting: (startedAt?: Date) => Promise<void>
  preferredFastStartTime: PreferredFastStartTime | null
  setShowSuccessfulFastDialog: (value: boolean) => void
  updateSessionStartedAt: (updatedStartedAt: Date) => void
  recordStreakOutcome: (outcome: IncrementStreakParams) => Promise<void>
}

export default function FastingTimer({
  planId,
  session,
  awardXp,
  isLoading,
  updatePlanId,
  preferredFastStartTime,
  ...rest
}: FastingTimerProps) {
  if (isLoading) return <FastingTimerSkeleton />

  if (!session || !planId) {
    return (
      <InactiveFastingTimer
        planId={planId}
        awardXp={awardXp}
        updatePlanId={updatePlanId}
        startFasting={rest.startFasting}
        preferredFastStartTime={preferredFastStartTime}
      />
    )
  }

  return (
    <ActiveFastingTimer
      {...rest}
      planId={planId}
      session={session}
      awardXp={awardXp}
    />
  )
}
