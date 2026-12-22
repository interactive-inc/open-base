import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import type { WhistleblowingContentContext } from "@open-base/core/compliance/whistleblowing/interface/ports/whistleblowing-content-sealer"
import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"

/**
 * 通報の中身を暗号化し開く鍵。配備の `WHISTLEBLOWING_CONTENT_KEYS` から要求ごとに作る。鍵が無いか違えば、書き込みは
 * 断られ、読み取りは失敗になり、平文を返さない。
 */
export function whistleblowingContents(c: Context<HonoEnv>): WhistleblowingContentContext {
  return {
    contents: JsonSealer.fromEnv(c.env.WHISTLEBLOWING_CONTENT_KEYS, "WHISTLEBLOWING_CONTENT_KEYS"),
  }
}
