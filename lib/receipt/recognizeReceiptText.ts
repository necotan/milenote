/**
 * 画像の文字を端末内の Tesseract.js で読み取り、テキストを返す。画像はどこにも送信しない
 * 初回は OCR エンジンと日本語・英語の言語データ(合計 約6MB)を public/tesseract/ から取得する
 */
export async function recognizeReceiptText(image: HTMLCanvasElement): Promise<string> {
  // ライブラリ本体も数MBあるため、読み取りを始めたときに初めて読み込む
  const { createWorker, PSM } = await import("tesseract.js")
  // 既定では jsDelivr から実行コードと言語データを読むため、自サイトに置いたもの(scripts/copyTesseractAssets.mjs)に向ける
  const worker = await createWorker(["jpn", "eng"], undefined, {
    workerPath: "/tesseract/worker.min.js",
    corePath: "/tesseract/core",
    langPath: "/tesseract/lang",
  })
  try {
    // 既定の自動レイアウト解析(PSM 3)はレシートの給油行を丸ごと落とすことがあり、検証では単一ブロック扱いだけが安定した
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" })
    const { data } = await worker.recognize(image)
    return data.text
  } finally {
    // ワーカーは言語データを抱えて数十MBのメモリを使い続けるため、読み取りごとに終了する
    await worker.terminate()
  }
}
