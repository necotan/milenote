import { SlidersHorizontal } from "lucide-react"

export function FilterButton({
  title,
  activeCount,
  onClick,
}: {
  title: string
  /** 選択中の条件の数。0 のときはバッジを出さない */
  activeCount: number
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="relative size-8 flex items-center justify-center rounded-full bg-white text-slate-600 hover:text-slate-800 dark:bg-card dark:text-muted-foreground dark:hover:text-foreground transition-all active:scale-90"
    >
      <SlidersHorizontal size={15} />
      {activeCount > 0 && (
        <span className="absolute -top-1.5 -right-1.5 flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold tabular-nums">
          {activeCount}
        </span>
      )}
    </button>
  )
}
