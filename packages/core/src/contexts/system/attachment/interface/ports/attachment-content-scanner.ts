import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-bytes.definition"
import type { AttachmentScanVerdict } from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-scan.definition"

export type AttachmentContentScanInput = Readonly<{
  attachmentId: string
  contentType: string
  byteSize: number
  plaintextSha256: string
  content: AttachmentBytes
}>

export type AttachmentContentScanResult = Readonly<{
  verdict: AttachmentScanVerdict
  /** 判定の補足の短い符号（`[a-z0-9_.-]{1,64}`）。検出名や個人の情報を入れない。 */
  reasonCode?: string
}>

/**
 * 添付の内容を検査する接続点。配備がcompositionで実装を渡す。検査を実行できなかったとき、
 * 時間切れ、判定が読めないときは Error を返すか例外を投げ、System はどれも failed として扱う。
 * 実装は復号した内容を外へ送るため、送り先と保存の有無を配備が確かめる。
 */
export interface AttachmentContentScanner {
  scan(input: AttachmentContentScanInput): Promise<AttachmentContentScanResult | Error>
}

/**
 * 内容の検査に使う配備の接続点と設定。検査器はcompositionが要求ごとの変数 `attachmentScanner` に置く。
 * 検査器が無く設定も無ければ、添付は pending のまま残り取り出せない。
 */
export type SystemAttachmentScanContext = Readonly<{
  var: Readonly<{ attachmentScanner?: AttachmentContentScanner }>
  env: Readonly<{ ATTACHMENT_SCAN_NOT_CONFIGURED?: string }>
}>
