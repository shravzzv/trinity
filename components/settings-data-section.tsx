'use client'

import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from './ui/button'
import { Card, CardContent } from './ui/card'
import { Separator } from './ui/separator'
import { Spinner } from './ui/spinner'
import { useFastingContext } from '@/providers/fasting-provider'
import { useWeightContext } from '@/providers/weight-provider'
import { useGamificationContext } from '@/providers/gamification-provider'
import { Switch } from './ui/switch'
import { Label } from './ui/label'

export default function SettingsDataSection() {
  const [isFastingResetLoading, setIsFastingResetLoading] = useState(false)
  const [isWeightResetLoading, setIsWeightResetLoading] = useState(false)
  const [isStreakHistoryResetLoading, setIsStreakHistoryResetLoading] =
    useState(false)

  const [isFastingResetDialogOpen, setIsFastingResetDialogOpen] =
    useState(false)
  const [isWeightResetDialogOpen, setIsWeightResetDialogOpen] = useState(false)
  const [isStreakHistoryResetDialogOpen, setIsStreakHistoryResetDialogOpen] =
    useState(false)

  const [preserveLongestStreak, setPreserveLongestStreak] = useState(true)

  const { resetWeightProgress } = useWeightContext()
  const { resetFastingProgress } = useFastingContext()
  const { resetStreakHistory } = useGamificationContext()

  const handleFastsReset = async () => {
    setIsFastingResetLoading(true)

    try {
      await resetFastingProgress()
      setIsFastingResetDialogOpen(false)
      toast.success('Fasting progress has been reset')
    } finally {
      setIsFastingResetLoading(false)
    }
  }

  const handleWeightsReset = async () => {
    setIsWeightResetLoading(true)

    try {
      await resetWeightProgress()
      setIsWeightResetDialogOpen(false)
      toast.success('Weight progress has been reset')
    } finally {
      setIsWeightResetLoading(false)
    }
  }

  const handleStreakHistoryReset = async () => {
    setIsStreakHistoryResetLoading(true)

    try {
      await resetStreakHistory({ preserveLongestStreak })
      setIsStreakHistoryResetDialogOpen(false)
      toast.success('Streak history has been reset')
    } catch (error) {
      console.error(error)
      toast.error('Failed to finish resetting streak history')
    } finally {
      setIsStreakHistoryResetLoading(false)
    }
  }

  return (
    <section className='space-y-6'>
      <h2 className='font-semibold'>Data</h2>

      <Card>
        <CardContent className='flex flex-col gap-4'>
          <div className='flex items-center justify-between'>
            <div className='space-y-1'>
              <p className='text-base font-medium'>Reset fasting progress</p>
              <p className='text-muted-foreground text-xs'>
                This will remove all your fasting history.
              </p>
            </div>

            <AlertDialog
              open={isFastingResetDialogOpen}
              onOpenChange={(open) => {
                if (!isFastingResetLoading) {
                  setIsFastingResetDialogOpen(open)
                }
              }}
            >
              <AlertDialogTrigger asChild>
                <Button variant='outline' size='sm'>
                  <RotateCcw />
                  Reset
                </Button>
              </AlertDialogTrigger>

              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogMedia>
                    <RotateCcw />
                  </AlertDialogMedia>

                  <AlertDialogTitle>
                    Reset all your fasting data?
                  </AlertDialogTitle>

                  <AlertDialogDescription>
                    This action cannot be undone. This will permanently delete
                    your fasting data from our servers.
                  </AlertDialogDescription>
                </AlertDialogHeader>

                <AlertDialogFooter>
                  <AlertDialogCancel disabled={isFastingResetLoading}>
                    Cancel
                  </AlertDialogCancel>

                  <AlertDialogAction
                    variant='destructive'
                    disabled={isFastingResetLoading}
                    onClick={(event) => {
                      event.preventDefault()
                      void handleFastsReset()
                    }}
                  >
                    {isFastingResetLoading ? (
                      <>
                        <Spinner />
                        Resetting...
                      </>
                    ) : (
                      'Reset fasting data'
                    )}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>

          <Separator />

          <div className='flex items-center justify-between'>
            <div className='space-y-1'>
              <p className='text-base font-medium'>Reset weight progress</p>
              <p className='text-muted-foreground text-xs'>
                This will remove all your weight entries.
              </p>
            </div>

            <AlertDialog
              open={isWeightResetDialogOpen}
              onOpenChange={(open) => {
                if (!isWeightResetLoading) {
                  setIsWeightResetDialogOpen(open)
                }
              }}
            >
              <AlertDialogTrigger asChild>
                <Button variant='outline' size='sm'>
                  <RotateCcw />
                  Reset
                </Button>
              </AlertDialogTrigger>

              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogMedia>
                    <RotateCcw />
                  </AlertDialogMedia>

                  <AlertDialogTitle>
                    Reset all your weight data?
                  </AlertDialogTitle>

                  <AlertDialogDescription>
                    This action cannot be undone. This will permanently delete
                    your weight data from our servers.
                  </AlertDialogDescription>
                </AlertDialogHeader>

                <AlertDialogFooter>
                  <AlertDialogCancel disabled={isWeightResetLoading}>
                    Cancel
                  </AlertDialogCancel>

                  <AlertDialogAction
                    variant='destructive'
                    disabled={isWeightResetLoading}
                    onClick={(event) => {
                      event.preventDefault()
                      void handleWeightsReset()
                    }}
                  >
                    {isWeightResetLoading ? (
                      <>
                        <Spinner />
                        Resetting...
                      </>
                    ) : (
                      'Reset weight data'
                    )}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>

          <Separator />

          <div className='flex items-center justify-between'>
            <div className='space-y-1'>
              <p className='text-base font-medium'>Reset streak history</p>
              <p className='text-muted-foreground text-xs'>
                This will reset your streak to zero and empty the streak
                calendar.
              </p>
            </div>

            <AlertDialog
              open={isStreakHistoryResetDialogOpen}
              onOpenChange={(open) => {
                if (!isStreakHistoryResetLoading) {
                  setIsStreakHistoryResetDialogOpen(open)
                }
                setPreserveLongestStreak(true)
              }}
            >
              <AlertDialogTrigger asChild>
                <Button variant='outline' size='sm'>
                  <RotateCcw />
                  Reset
                </Button>
              </AlertDialogTrigger>

              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogMedia>
                    <RotateCcw />
                  </AlertDialogMedia>

                  <AlertDialogTitle>
                    Reset your streak history?
                  </AlertDialogTitle>

                  <AlertDialogDescription>
                    This action cannot be undone. This will permanently delete
                    your streak history data from our servers.
                  </AlertDialogDescription>
                </AlertDialogHeader>

                <div className='flex items-center justify-center gap-4'>
                  <Label htmlFor='preserve-longest-streak'>
                    Preserve longest streak
                  </Label>

                  <Switch
                    id='preserve-longest-streak'
                    checked={preserveLongestStreak}
                    onCheckedChange={(c) => setPreserveLongestStreak(c)}
                    disabled={isStreakHistoryResetLoading}
                  />
                </div>

                <AlertDialogFooter>
                  <AlertDialogCancel disabled={isStreakHistoryResetLoading}>
                    Cancel
                  </AlertDialogCancel>

                  <AlertDialogAction
                    variant='destructive'
                    disabled={isStreakHistoryResetLoading}
                    onClick={(event) => {
                      event.preventDefault()
                      void handleStreakHistoryReset()
                    }}
                  >
                    {isStreakHistoryResetLoading ? (
                      <>
                        <Spinner />
                        Resetting...
                      </>
                    ) : (
                      'Reset streak history'
                    )}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
