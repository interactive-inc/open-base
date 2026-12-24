/**
 * バッチが、意図して止める文で止まったかを判定する。これ以外の失敗は本物の DB エラーとして伝播させる。
 *
 * `reason` を省くと、理由を持たない止める文（`batchGuard` と `abortWhenPreviousStatementChangedNoRows`）を見分ける。
 * `reason` を渡すと、`json_extract('{}', '<理由>')` で止める文を、その理由だけに絞って見分ける。D1 は理由を誤りの文に
 * 「bad JSON path: 'recipient_not_found'」のように書く。
 */
export function isAbortedByGuard(error: unknown, reason?: string): boolean {
  if (!(error instanceof Error)) {
    return false
  }

  return reason === undefined
    ? error.message.includes("malformed JSON")
    : new RegExp(`(?:bad JSON path:|JSON path error near)\\s*['"]${reason}['"]`, "i").test(
        error.message,
      )
}
