import type { AttachmentBytes } from "@open-base/core/attachment/attachment/domain/values/attachment-bytes.value"

/**
 * 添付の内容を検査する接続点。配備がcompositionで要求ごとの変数 `attachmentScanner` に実装を置く。
 * 検査を実行できなかったとき、時間切れ、判定が読めないときは Error を返すか例外を投げ、
 * System はどれも failed として扱う。検査器が無く設定も無ければ、添付は pending のまま残り取り出せない。
 * 内容は流れで渡し、壊れていれば途中で失敗する。最後まで読めた内容だけを判定する。
 * 実装は復号した内容を外へ送るため、送り先と保存の有無を配備が確かめる。
 */
export interface AttachmentContentScanner {
  scan(
    input: Readonly<{
      attachmentId: string
      contentType: string
      byteSize: number
      plaintextSha256: string
      content: ReadableStream<AttachmentBytes>
    }>,
  ): Promise<
    | Readonly<{
        verdict: "clean" | "infected"

        /** 判定の補足の短い符号（`[a-z0-9_.-]{1,64}`）。検出名や個人の情報を入れない。 */
        reasonCode?: string
      }>
    | Error
  >
}
