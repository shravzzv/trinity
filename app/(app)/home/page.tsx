/**
 * @fileoverview The home page of the app.
 * Is accessible with or without authentication.
 */

'use client'

import FastingStatistics from '@/components/fasting-statistics'
import FastingTimer from '@/components/fasting-timer'
import WeightStatistics from '@/components/weight-statistics'
import ProgressCard from '@/components/progress-card'
import { useFastingContext } from '@/providers/fasting-provider'
import { useWeightContext } from '@/providers/weight-provider'
import { useGamificationContext } from '@/providers/gamification-provider'
import AchievementCelebrationDialog from '@/components/achievement-celebration-dialog'
import { useEffect, useState } from 'react'
import { useNetworkContext } from '@/providers/network-provider'
import { requestSync } from '@/lib/sync'

export default function Page() {
  const {
    fasts,
    planId,
    addFast,
    session,
    deleteFast,
    updateFast,
    endFasting,
    startFasting,
    updatePlanId,
    startAnchoredSession,
    preferredFastStartTime,
    updateSessionStartedAt,
    isLoading: isFastingStateLoading,
  } = useFastingContext()

  const {
    entries,
    targetWeightKg,
    addWeightEntry,
    updateWeightEntry,
    deleteWeightEntry,
    isLoading: isWeightStateLoading,
  } = useWeightContext()

  const {
    xp,
    anchors,
    awardXp,
    awardAnchor,
    spendAnchor,
    streakHistory,
    currentAchievement,
    dismissAchievement,
    recordStreakOutcome,
    isLoading: isGamificationLoading,
  } = useGamificationContext()

  const [showAchivementCelebration, setShowAchivementCelebration] =
    useState(false)
  const [showSuccessfulFastDialog, setShowSuccessfulFastDialog] =
    useState(false)

  useEffect(() => {
    if (showSuccessfulFastDialog) return

    const showAchivement = () => setShowAchivementCelebration(true)
    if (currentAchievement) showAchivement()
  }, [currentAchievement, showSuccessfulFastDialog])

  const { isOnline } = useNetworkContext()

  useEffect(() => {
    if (!isOnline) return

    void requestSync().catch(console.error)
  }, [isOnline])

  return (
    <>
      <div className='grid items-start gap-8 sm:grid-cols-2 lg:grid-cols-3'>
        <div className='space-y-8'>
          <ProgressCard
            xp={xp}
            fasts={fasts}
            anchors={anchors}
            streakHistory={streakHistory}
            isLoading={isGamificationLoading}
          />

          <FastingTimer
            fasts={fasts}
            planId={planId}
            anchors={anchors}
            session={session}
            awardXp={awardXp}
            endFasting={endFasting}
            awardAnchor={awardAnchor}
            spendAnchor={spendAnchor}
            startFasting={startFasting}
            updatePlanId={updatePlanId}
            isLoading={isFastingStateLoading}
            recordStreakOutcome={recordStreakOutcome}
            startAnchoredSession={startAnchoredSession}
            updateSessionStartedAt={updateSessionStartedAt}
            preferredFastStartTime={preferredFastStartTime}
            showSuccessfulFastDialog={showSuccessfulFastDialog}
            setShowSuccessfulFastDialog={setShowSuccessfulFastDialog}
          />
        </div>

        <FastingStatistics
          fasts={fasts}
          planId={planId}
          addFast={addFast}
          updateFast={updateFast}
          deleteFast={deleteFast}
          isLoading={isFastingStateLoading}
          preferredFastStartTime={preferredFastStartTime}
        />

        <WeightStatistics
          entries={entries}
          awardXp={awardXp}
          addWeight={addWeightEntry}
          targetWeight={targetWeightKg}
          updateWeight={updateWeightEntry}
          deleteWeight={deleteWeightEntry}
          isLoading={isWeightStateLoading}
        />
      </div>

      <AchievementCelebrationDialog
        open={showAchivementCelebration}

        onOpenChange={(open) => {
          setShowAchivementCelebration(open)
          if (!open) dismissAchievement()
        }}

        achievement={currentAchievement}

        close={() => {
          setShowAchivementCelebration(false)
          dismissAchievement()
        }}
      />
    </>
  )
}
