"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/utils/supabase"
import { listCarImagePaths } from "@/utils/carImage"
import type { Car } from "@/lib/types"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter, DialogActionButton } from "@/components/ui/dialog"
import { toast } from "sonner"
import { getSessionUser } from "@/lib/hooks/useSupabaseUser"
import { useTranslation } from "@/lib/i18n"

export function DeleteCarDialog({ car, recordCount, wishlistCount, onClose, onDeleted }: {
  car: Car
  recordCount: number
  wishlistCount: number
  onClose: () => void
  /** DB と Storage からの削除後に呼ばれる。ダイアログを閉じ、関連データを含むキャッシュを更新すること */
  onDeleted: (carId: string) => void
}) {
  const [confirmName, setConfirmName] = useState("")
  const [deleting, setDeleting] = useState(false)
  const [recurringCount, setRecurringCount] = useState<number | null>(null)

  const supabase = createClient()
  const { t } = useTranslation()

  // 定期費用はガレージで取得していないため、削除される件数をここで取得
  useEffect(() => {
    let cancelled = false
    createClient()
      .from("recurring_costs")
      .select("id", { count: "exact", head: true })
      .eq("car_id", car.id)
      .then(({ count }) => {
        if (!cancelled) setRecurringCount(count ?? 0)
      })
    return () => { cancelled = true }
  }, [car.id])

  // records、wishlists、recurring_costs、odo_logs は FK の ON DELETE CASCADE で車本体と一緒に削除される
  // Storage の車画像は FK では消えないため、削除前に明示的に削除する
  const handleDelete = async () => {
    if (confirmName !== car.name) {
      toast.error(t("garage.name_mismatch"))
      return
    }

    setDeleting(true)
    try {
      const user = await getSessionUser()
      if (!user) return

      // Storage の車画像を削除する（過去にアップロードした孤立画像も car_id プレフィックスで一括削除）
      const { paths: targets } = await listCarImagePaths(supabase, user.id, car.id)
      if (targets.length > 0) {
        await supabase.storage.from("cars").remove(targets)
      }

      const { error } = await supabase.from("cars").delete().eq("id", car.id)
      if (error) {
        toast.error(t("common.delete_failed") + ": " + error.message)
      } else {
        toast.success(t("garage.car_deleted", { name: car.name }))
        onDeleted(car.id)
      }
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !deleting) onClose() }}>
      {/* スマホでキーボードが勝手に開かないよう、確認入力欄への自動フォーカスは止める */}
      <DialogContent showCloseButton={false} className="max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogTitle className="pr-0">{t("garage.delete_car_title")}</DialogTitle>
        <DialogDescription className="mt-2">
          <span className="font-bold text-slate-800 dark:text-foreground">{t("garage.delete_car_message", { name: car.name })}</span><br />
          {t("garage.delete_car_warning")}
        </DialogDescription>
        <p className="mt-3 text-xs font-bold text-red-600 dark:text-red-300">
          {t("garage.delete_car_data_count", {
            records: recordCount,
            wishlists: wishlistCount,
            recurring: recurringCount ?? "…",
          })}
        </p>
        <p className="mt-1 text-xs text-slate-600 dark:text-muted-foreground">
          {t("garage.delete_car_archive_hint")}
        </p>
        <div className="mt-5 space-y-2">
          <p className="text-xs font-bold text-slate-800 dark:text-foreground">
            {t("garage.delete_confirm_instruction")}
          </p>
          <Input
            placeholder={car.name}
            value={confirmName}
            onChange={(e) => setConfirmName(e.target.value)}
            className="bg-white dark:bg-card placeholder:text-slate-300 dark:placeholder:text-muted-foreground"
          />
        </div>
        <DialogFooter>
          <DialogActionButton
            variant="outline"
            disabled={deleting}
            onClick={onClose}
          >
            {t("common.cancel")}
          </DialogActionButton>
          <DialogActionButton
            destructive
            disabled={confirmName !== car.name || deleting}
            onClick={handleDelete}
          >
            {deleting ? t("common.deleting") : t("common.delete_action")}
          </DialogActionButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
