"use client"

import type { ReactNode } from "react"
import { BarStack, usePlotArea } from "recharts"

export const MAX_BAR_SIZE = 56

const RADIUS_RATIO = 0.25
// PCの太い棒が丸くなりすぎないようにする上限
const MAX_RADIUS = 4

type RoundedBarStackProps = {
  /** X軸に並ぶ棒の本数(データの件数) */
  barCount: number
  /** 親の BarChart の barCategoryGap と同じ値(%) */
  categoryGapPercent: number
  children: ReactNode
}

/**
 * 上端の角丸を棒の幅に比例させる BarStack。
 * BarChart の中で使い、BarChart の maxBarSize には MAX_BAR_SIZE を渡す。
 */
export function RoundedBarStack({ barCount, categoryGapPercent, children }: RoundedBarStackProps) {
  const plotArea = usePlotArea()

  // Recharts は棒の幅を公開していないため、内部と同じ式で求める
  const bandSize = plotArea && barCount > 0 ? plotArea.width / barCount : 0
  const barSize = Math.min(Math.round(bandSize * (1 - (2 * categoryGapPercent) / 100)), MAX_BAR_SIZE)
  const radius = Math.min(barSize * RADIUS_RATIO, MAX_RADIUS)

  return <BarStack radius={[radius, radius, 0, 0]}>{children}</BarStack>
}
