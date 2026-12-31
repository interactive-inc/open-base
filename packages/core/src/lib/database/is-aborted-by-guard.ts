/**
 * バッチが、意図して止める文で止まったかを判定する。これ以外の失敗は本物の DB エラーとして伝播させる。
 *
 * `reason` を省くと、理由を持たない止める文（`batchGuard` と `abortWhenPreviousStatementChangedNoRows`）を見分ける。
 * `reason` を渡すと、`json_extract('{}', '<理由>')` で止める文を、その理由だけに絞って見分ける。D1 は理由を誤りの文に
 * 「bad JSON path: 'recipient_not_found'」のように書く。
 *
 * 原因を包んで返す保存先だけが causes を選ぶ。省略時は受け取った失敗だけを見る。
 */
export function isAbortedByGuard(
  error: unknown,
  reason?: string,
  scope: "self" | "causes" = "self",
): boolean {
  const visited = scope === "causes" ? new Set<Error>() : undefined
  const expected = reason?.toLowerCase()
  for (
    let current = error;
    current instanceof Error && !visited?.has(current);
    current = current.cause
  ) {
    if (expected === undefined) {
      if (current.message.includes("malformed JSON")) {
        return true
      }
    } else {
      for (const match of current.message.matchAll(
        /(?:bad JSON path:|JSON path error near)\s*['"]([^'"]*)['"]/gi,
      )) {
        if (match[1]?.toLowerCase() === expected) {
          return true
        }
      }
    }

    if (!visited) {
      return false
    }

    visited.add(current)
  }

  return false
}
