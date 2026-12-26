import { useMemo } from "react"
import { useTheme } from "next-themes"

type ChartChrome = {
  gridStroke: string
  axisTick: string
  sliceStroke: string
  tooltipBg: string
  tooltipBorder: string
  tooltipText: string
  tooltipLabel: string
  labelLineStroke: string
  pieLabelFill: string
  cursorFill: string
}

/** グリッド線、軸目盛り、円グラフの区切り線、ツールチップ背景などの構造部分だけをテーマに応じて出し分ける */
export function useChartChrome(): ChartChrome {
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === "dark"
  return useMemo(() => ({
    gridStroke: isDark ? "#404040" : "#f5f5f5",
    axisTick: "#737373",
    sliceStroke: isDark ? "#18181b" : "#ffffff",
    tooltipBg: isDark ? "#404040" : "#f5f5f5",
    tooltipBorder: isDark ? "#525252" : "#d4d4d4",
    tooltipText: isDark ? "#f5f5f5" : "#404040",
    tooltipLabel: isDark ? "#a3a3a3" : "#525252",
    labelLineStroke: isDark ? "#525252" : "#d4d4d4",
    pieLabelFill: isDark ? "#a3a3a3" : "#525252",
    cursorFill: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
  }), [isDark])
}
