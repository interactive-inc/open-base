/**
 * 添付の内容の検査（マルウェアの検査）の状態。
 * pending は検査の結果を待つ。clean は検査で問題が無かった。infected は検査で有害と判定された。
 * failed は検査を実行できなかった。unscanned は配備が検査を構成しないと明示した設定の下で預かった。
 * 取り出しと証拠としての紐付けを許すのは clean と unscanned だけで、ほかは拒否する。
 */
export const ATTACHMENT_SCAN_STATES = [
  "pending",
  "clean",
  "infected",
  "failed",
  "unscanned",
] as const

export type AttachmentScanState = (typeof ATTACHMENT_SCAN_STATES)[number]

/** 検査器が返す判定。検査を実行できなかったときは判定でなく Error を返す。 */
export type AttachmentScanVerdict = "clean" | "infected"

export type AttachmentScan = Readonly<{
  attachmentId: string
  state: AttachmentScanState
  revision: number
  reasonCode: string | null
  updatedAt: Date
}>
