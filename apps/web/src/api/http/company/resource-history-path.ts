import { z } from "zod"

// 既存の経路の制限を保ち、会社の資源履歴だけ末尾に任意の資源 ID を受け取る。
// 区切りや操作名を復号しない。ID の一節を一度だけ復号して正規の表記に戻す。
const resource = /^\/company\/resource-history\/([A-Za-z0-9_-]+)\/([^/?#]+)$/u
export const resourceHistoryPath = z.string().transform((path, context) => {
  const match = resource.exec(path)
  if (match && match[2] !== undefined) {
    try {
      const id = decodeURIComponent(match[2])
      if (id !== "." && id !== ".." && !/[\s\p{Cc}\\/]/u.test(id) && !/%(?:2e|2f|5c)/i.test(id)) {
        return `/company/resource-history/${match[1]}/${encodeURIComponent(id)}`
      }
    } catch {
      // 不完全な符号化は送信しない。
    }
  }
  context.addIssue({ code: "custom", message: "Invalid Company resource history path" })
  return z.NEVER
})
