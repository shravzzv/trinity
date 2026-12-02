'use client'

import { Card, CardContent } from './ui/card'
import StreakDialog from './streak-dialog'
import AnchorsDialog from './anchors-dialog'
import LevelsDialog from './levels-dialog'
import type { Fast } from '@/types/fasting'
import ProgressCardSkeleton from './progress-card-skeleton'
import type { StreakHistoryItem } from '@/types/gamification'
import { getStreakCounters } from '@/lib/gamification'

interface ProgressCardProps {
  xp: number
  fasts: Fast[]
  anchors: number
  isLoading: boolean
  streakHistory: StreakHistoryItem[]
}

export default function ProgressCard({
  xp,
  anchors,
  isLoading,
  streakHistory,
}: ProgressCardProps) {
  if (isLoading) return <ProgressCardSkeleton />

  const { currentStreak, longestStreak } = getStreakCounters(streakHistory)

  return (
    <Card className='py-2'>
      <CardContent className='grid grid-cols-3 gap-2 px-2'>
        <StreakDialog
          streakHistory={streakHistory}
          currentStreak={currentStreak}
          longestStreak={longestStreak}
        />
        <AnchorsDialog anchors={anchors} currentStreak={currentStreak} />
        <LevelsDialog xp={xp} />
      </CardContent>
    </Card>
  )
}
