// スマホ写真(長辺 4000px 級)のままだと処理が遅くメモリも食う。レシートの文字はこの大きさでも十分読める
const MAX_LONG_SIDE = 2000

/**
 * OCR 用に画像を縮小した canvas を返す。EXIF の向きは補正する
 * 使い終わったら releaseCanvas を呼ぶ
 */
export async function prepareReceiptImage(file: Blob): Promise<HTMLCanvasElement> {
  // グレースケール化と二値化は Tesseract が内部で行う。事前に二値化すると検証では精度が下がったため、縮小だけにする
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  const scale = Math.min(1, MAX_LONG_SIDE / Math.max(bitmap.width, bitmap.height))

  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)

  const ctx = canvas.getContext("2d")
  if (!ctx) {
    bitmap.close()
    throw new Error("canvas context unavailable")
  }

  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

// iOS Safari は canvas の合計メモリに上限があり、GC を待つと次の読み取りで描画に失敗することがあるため、サイズを 0 にして即座に解放する
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0
  canvas.height = 0
}
