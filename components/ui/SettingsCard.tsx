import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { SkeletonText } from "@/components/ui/skeleton"

const DESCRIPTION_COLUMN_CLASS = "md:w-1/3 pt-6 pb-6 px-0 mx-6 md:px-6 md:mx-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-border bg-white dark:bg-card"

const contentColumnClass = (compact: boolean) => cn("md:w-2/3", compact ? "px-6 py-3" : "p-6")

/** 左に見出しと説明、右に設定項目を置くカード。`compact` は、行自体に余白がある ListGroup だけを置くときに使う */
export function SettingsCard({
  icon: Icon,
  title,
  description,
  compact = false,
  children,
}: {
  icon: LucideIcon
  title: string
  description: string
  compact?: boolean
  children: ReactNode
}) {
  return (
    <Card className="border-none bg-white dark:bg-card overflow-hidden rounded-xl">
      <div className="md:flex">
        <div className={DESCRIPTION_COLUMN_CLASS}>
          <h2 className="text-base font-bold text-slate-800 dark:text-foreground flex items-center gap-2 mb-2">
            <Icon size={18} className="text-slate-600 dark:text-muted-foreground" /> {title}
          </h2>
          <p className={cn("text-xs text-slate-600 dark:text-muted-foreground leading-relaxed", !compact && "mb-4")}>
            {description}
          </p>
        </div>
        <div className={contentColumnClass(compact)}>{children}</div>
      </div>
    </Card>
  )
}

export function SettingsCardSkeleton({
  titleWidth,
  compact = false,
  children,
}: {
  /** 見出しの幅を表すTailwindクラス（例: `w-24`） */
  titleWidth: string
  compact?: boolean
  children: ReactNode
}) {
  return (
    // 実カードは Card 自体の py-4 により区切り線が上下の枠に接しないため、ただの div であるスケルトンにも同じ py-4 を付与する
    <div className="bg-white dark:bg-card rounded-xl overflow-hidden py-4">
      <div className="md:flex">
        <div className={cn(DESCRIPTION_COLUMN_CLASS, "space-y-2")}>
          <SkeletonText size="base" className={titleWidth} />
          {/* 実カードの説明文は leading-relaxed のため行間を明示する */}
          <SkeletonText size="xs" leading="relaxed" className="w-full" />
          <SkeletonText size="xs" leading="relaxed" className="w-4/5" />
        </div>
        <div className={contentColumnClass(compact)}>{children}</div>
      </div>
    </div>
  )
}
