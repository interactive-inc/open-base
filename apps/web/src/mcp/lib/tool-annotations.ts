import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js"

/** ツールの性質。呼び出す側のAIが、実行の前に利用者へ確かめるかを決めるために使う。 */
export const toolAnnotations = {
  /** 読み取りだけのツール。 */
  readOnly: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  /** 記録を足す・改めるツール。利用者の明示の意図が要る。 */
  write: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  /** 取消・削除・停止など、戻せないか影響の大きいツール。 */
  destructive: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
} satisfies Record<string, ToolAnnotations>
