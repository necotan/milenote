import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export function SettingsToggle<T extends string>({
  value,
  options,
  onChange,
  size = "default",
  className,
}: {
  /** 選択値がまだ決まらない間（テーマの読み込み前など）は null を渡すと、どれも選択中にならない */
  value: T | null
  options: { value: T; label: string; icon?: ReactNode }[]
  onChange: (value: T) => void
  size?: "default" | "sm"
  className?: string
}) {
  return (
    <div className={cn("inline-flex shrink-0 rounded-full bg-slate-100 dark:bg-surface-2 p-1", className)}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={cn(
              "flex items-center gap-1.5 py-1.5 rounded-full font-bold transition-all",
              size === "default" ? "px-5 text-sm" : option.icon ? "px-3 text-xs" : "px-4 text-xs",
              active
                ? "bg-white dark:bg-surface-3 text-slate-900 dark:text-foreground shadow-sm"
                : "text-slate-600 dark:text-muted-foreground hover:text-slate-700 dark:hover:text-foreground"
            )}
          >
            {option.icon}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
