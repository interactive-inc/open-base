/**
 * 手続きの版を保存した時の一意制約と、版の飛び越しを止めるトリガーの失敗。
 * 意図的に止めたバッチの判定は、呼び出した側で理由を指定して行う。
 */
export function isProcedureRevisionConflict(cause: unknown): boolean {
  return (
    cause instanceof Error &&
    (cause.message.includes("UNIQUE constraint failed") ||
      cause.message.includes("invalid system procedure revision"))
  )
}
