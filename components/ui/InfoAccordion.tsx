"use client"

import { useId, useState, type ReactNode } from "react"
import { ChevronDown, Info } from "lucide-react"

import { cn } from "@/lib/utils"

const EASE_APPLE = "cubic-bezier(0.32, 0.72, 0, 1)"

/**
 * 見出しだけを見せ、タップで説明を開く。初期状態は閉じている
 * 形は統計ページの期間選択に合わせ、ページに直接置く前提で card の面にしている。children の文字サイズや色は呼び出し側で決める
 */
function InfoAccordion({ title, className, children }: { title: ReactNode; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const contentId = useId()

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-controls={contentId}
        className="flex w-full items-center gap-2 rounded-xl bg-white dark:bg-card px-3 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-muted/50"
      >
        <Info size={14} className="shrink-0 text-slate-600 dark:text-muted-foreground" />
        <span className="text-sm font-bold text-slate-800 dark:text-foreground">{title}</span>
        <ChevronDown
          size={16}
          className="ml-auto shrink-0 text-slate-500 dark:text-muted-foreground"
          style={{
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
            transition: `transform 380ms ${EASE_APPLE}`,
          }}
        />
      </button>
      <div
        id={contentId}
        aria-hidden={!open}
        className="grid"
        style={{
          gridTemplateRows: open ? "1fr" : "0fr",
          transition: `grid-template-rows 380ms ${EASE_APPLE} ${open ? "0ms" : "140ms"}`,
        }}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className={cn("mt-2.5 rounded-xl bg-white dark:bg-card px-3 py-2.5", !open && "pointer-events-none")}
            // translate3d と will-change を併用し、Safari で transform のみのアニメーションがカクつくのを避ける
            style={{
              opacity: open ? 1 : 0,
              transform: open ? "translate3d(0, 0, 0)" : "translate3d(0, -8px, 0)",
              willChange: "opacity, transform",
              transitionProperty: "opacity, transform",
              transitionDuration: open ? "320ms" : "200ms",
              transitionTimingFunction: EASE_APPLE,
              transitionDelay: open ? "60ms" : "30ms",
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}

export { InfoAccordion }
