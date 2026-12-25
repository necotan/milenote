import type { ReactNode } from "react"
import type { useChipTapHandlers } from "@/lib/hooks/useChipTapHandlers"
import { cn } from "@/lib/utils"

/** `useChipTapHandlers` の戻り値。タッチ直後の click は隣のチップにも届きうるので、画面ごとに1つだけ作って全チップに渡す */
type ChipTapHandlers = ReturnType<typeof useChipTapHandlers>

export function FilterChip({
  active,
  count,
  onSelect,
  chipTapHandlers,
  children,
}: {
  active: boolean
  count?: number
  onSelect: () => void
  chipTapHandlers: ChipTapHandlers
  children: ReactNode
}) {
  return (
    <button
      type="button"
      {...chipTapHandlers(onSelect)}
      aria-pressed={active}
      className={cn(
        "text-xs font-bold px-3.5 py-2 rounded-full border transition-colors touch-manipulation",
        active
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-white text-slate-600 border-slate-200 hover:text-slate-700 hover:border-slate-300 dark:bg-card dark:text-muted-foreground dark:border-border dark:hover:text-foreground"
      )}
    >
      {children}
      {count !== undefined && <span className="ml-1.5 tabular-nums opacity-60">{count}</span>}
    </button>
  )
}

export function FilterChipGroup<T extends string>({
  label,
  allLabel,
  totalCount,
  options,
  selected,
  onChange,
  chipTapHandlers,
}: {
  label: string
  allLabel: string
  totalCount: number
  options: { value: T; label: string; count: number }[]
  /** 空配列は「すべて」を表す */
  selected: T[]
  onChange: (next: T[]) => void
  chipTapHandlers: ChipTapHandlers
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-2.5">
        <FilterChip
          active={selected.length === 0}
          count={totalCount}
          onSelect={() => onChange([])}
          chipTapHandlers={chipTapHandlers}
        >
          {allLabel}
        </FilterChip>
        {options.map(({ value, label: optionLabel, count }) => {
          const active = selected.includes(value)
          return (
            <FilterChip
              key={value}
              active={active}
              count={count}
              onSelect={() => onChange(active ? selected.filter((v) => v !== value) : [...selected, value])}
              chipTapHandlers={chipTapHandlers}
            >
              {optionLabel}
            </FilterChip>
          )
        })}
      </div>
    </div>
  )
}
