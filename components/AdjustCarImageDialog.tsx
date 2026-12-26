"use client"

import { useRef, useState } from "react"
import { createClient } from "@/utils/supabase"
import {
  getCarImageStyle,
  clampImagePosition,
  clampImageScale,
  DEFAULT_IMAGE_POSITION_X,
  DEFAULT_IMAGE_POSITION_Y,
  DEFAULT_IMAGE_SCALE,
  MIN_IMAGE_SCALE,
  MAX_IMAGE_SCALE,
  type CarImageTransform,
} from "@/utils/carImage"
import type { Car } from "@/lib/types"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter, DialogActionButton } from "@/components/ui/dialog"
import { Move } from "lucide-react"
import { toast } from "sonner"
import { useTranslation } from "@/lib/i18n"

// 写真の差し替え直後は車データの再取得を待たずに開くため、Car の一部だけを持つ
export type AdjustImageTarget = Pick<Car, "id" | "image_url"> & Partial<Pick<Car, "name">> & CarImageTransform

/** 位置とズームの初期値はマウント時の target から取るため、対象を切り替えるときは key を変えること */
export function AdjustCarImageDialog({ target, onClose, onSaved }: {
  target: AdjustImageTarget
  onClose: () => void
  onSaved: () => void
}) {
  // 既存ユーザーは NULL の可能性があるためデフォルトにフォールバック
  const [posX, setPosX] = useState(target.image_position_x ?? DEFAULT_IMAGE_POSITION_X)
  const [posY, setPosY] = useState(target.image_position_y ?? DEFAULT_IMAGE_POSITION_Y)
  const [scale, setScale] = useState(target.image_scale ?? DEFAULT_IMAGE_SCALE)
  const [saving, setSaving] = useState(false)
  const previewRef = useRef<HTMLDivElement>(null)
  const dragState = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null)

  const supabase = createClient()
  const { t } = useTranslation()

  const handlePointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragState.current = { startX: e.clientX, startY: e.clientY, baseX: posX, baseY: posY }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState.current || !previewRef.current) return
    const rect = previewRef.current.getBoundingClientRect()
    // ドラッグ量をプレビュー枠基準で % に換算（画像を掴んで動かす感覚にするため符号を反転）
    const dxPct = ((e.clientX - dragState.current.startX) / rect.width) * 100
    const dyPct = ((e.clientY - dragState.current.startY) / rect.height) * 100
    setPosX(clampImagePosition(dragState.current.baseX - dxPct))
    setPosY(clampImagePosition(dragState.current.baseY - dyPct))
  }

  const handlePointerUp = () => {
    dragState.current = null
  }

  const handleSave = async () => {
    setSaving(true)
    const payload = {
      image_position_x: clampImagePosition(posX),
      image_position_y: clampImagePosition(posY),
      image_scale: clampImageScale(scale),
    }
    const { error } = await supabase.from("cars").update(payload).eq("id", target.id)
    setSaving(false)
    if (error) {
      toast.error(t("garage.db_update_failed"))
    } else {
      toast.success(t("garage.position_saved"))
      onSaved()
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent showCloseButton={false} className="max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        <div className="flex items-center gap-3 text-slate-800 dark:text-foreground">
          <Move size={20} />
          <DialogTitle className="pr-0">{t("garage.adjust_image_title")}</DialogTitle>
        </div>
        <DialogDescription className="mt-2 text-xs text-slate-600 dark:text-muted-foreground font-medium">{t("garage.adjust_image_hint")}</DialogDescription>

        <div
          ref={previewRef}
          className="mt-4 relative aspect-[11/6] w-full bg-neutral-800 rounded-lg overflow-hidden cursor-move select-none touch-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {/* Storage の公開URLを直接表示し、getCarImageStyle の位置・ズームを img に当てるため next/image は使わない */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={target.image_url ?? undefined}
            alt={target.name}
            draggable={false}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            style={getCarImageStyle({ image_position_x: posX, image_position_y: posY, image_scale: scale })}
          />
        </div>

        <div className="mt-4 space-y-1">
          <div className="flex justify-between items-center">
            <Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.zoom")}</Label>
            <span className="text-xs font-medium text-slate-500 dark:text-muted-foreground tabular-nums">{scale.toFixed(1)}x</span>
          </div>
          <input
            type="range"
            min={MIN_IMAGE_SCALE}
            max={MAX_IMAGE_SCALE}
            step={0.1}
            value={scale}
            onChange={(e) => setScale(clampImageScale(parseFloat(e.target.value)))}
            className="w-full accent-slate-800 cursor-pointer"
          />
        </div>

        <DialogFooter>
          <DialogActionButton variant="secondary" disabled={saving} onClick={() => onClose()}>
            {t("common.cancel")}
          </DialogActionButton>
          <DialogActionButton disabled={saving} onClick={handleSave}>
            {saving ? t("common.saving") : t("common.save")}
          </DialogActionButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
