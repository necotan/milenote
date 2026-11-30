"use client"

import { useRef, useState } from "react"
import { ScanText } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { useTranslation } from "@/lib/i18n"
import { parseFuelReceipt, type ParsedFuelReceipt } from "@/lib/receipt/parseFuelReceipt"
import { prepareReceiptImage, releaseCanvas } from "@/lib/receipt/prepareReceiptImage"
import { recognizeReceiptText } from "@/lib/receipt/recognizeReceiptText"

type ReceiptScanButtonProps = {
  /** 読み取れた値を受け取る。保存はせず、フォームに入れてユーザーの確認を待つ */
  onScanned: (result: ParsedFuelReceipt) => void
  /** 選択中の車の fuel_type。レシートの油種と異なるときに警告する */
  carFuelType?: string | null
}

export function ReceiptScanButton({ onScanned, carFuelType }: ReceiptScanButtonProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [isScanning, setIsScanning] = useState(false)

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    // 同じ写真を選び直しても change が発火するようにする
    event.currentTarget.value = ""
    if (!file) return

    setIsScanning(true)
    const toastId = toast.loading(t("records.receipt_scanning"))
    let canvas: HTMLCanvasElement | null = null
    try {
      canvas = await prepareReceiptImage(file)
      const result = parseFuelReceipt(await recognizeReceiptText(canvas))
      if (!result) {
        toast.error(t("records.receipt_scan_failed"), { id: toastId })
        return
      }

      onScanned(result)
      toast[result.needsReview ? "warning" : "success"](
        t(result.needsReview ? "records.receipt_scanned_needs_review" : "records.receipt_scanned"),
        { id: toastId },
      )
      if (result.fuelType && carFuelType && result.fuelType !== carFuelType) {
        toast.warning(t("records.receipt_fuel_type_mismatch", {
          receipt: t(`fuel_types.${result.fuelType}`),
          car: t(`fuel_types.${carFuelType}`),
        }))
      }
    } catch {
      toast.error(t("records.receipt_scan_error"), { id: toastId })
    } finally {
      if (canvas) releaseCanvas(canvas)
      setIsScanning(false)
    }
  }

  return (
    <div className="space-y-1.5">
      <Button type="button" variant="outline" className="w-full" disabled={isScanning} onClick={() => inputRef.current?.click()}>
        <ScanText />
        {isScanning ? t("records.receipt_scanning_short") : t("records.receipt_scan")}
      </Button>
      {/* iOS は DOM に無い input を写真選択中に GC して読み込みが無言で失敗するため、DOM に置いておく */}
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
      <p className="text-[11px] text-slate-500 dark:text-muted-foreground">{t("records.receipt_scan_hint")}</p>
    </div>
  )
}
