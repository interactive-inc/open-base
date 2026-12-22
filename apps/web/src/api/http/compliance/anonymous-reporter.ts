import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { whistleblowingContents } from "@/api/http/compliance/whistleblowing-contents"

/**
 * 通報者の要求の準備。認証を求めず、アカウント、主体、セッション、IPアドレス、要求の識別子、時刻を使わない。
 * 監査の一行は通報者の行として日と通報の識別子と記録の参照だけを持つ。合成の入口はこの要求にセッションを
 * 結び付けない（`api/http/auth/anonymous-routes.ts`）。
 */
export function anonymousReporter(c: Context<HonoEnv>) {
  c.header("Cache-Control", "no-store")
  c.header("Referrer-Policy", "no-referrer")
  const now = c.var.now()
  const today = c.var.businessDateOf(now.toISOString())
  return { contents: whistleblowingContents(c), today, nowMs: now.getTime() }
}
