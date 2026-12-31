import { systemStepUpGrants as grants } from "@open-base/core/database/schema/system/identity/system-principal"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"
import { and, eq, exists, isNull, sql } from "drizzle-orm"

type Props = Readonly<{ accountId: string; token: string; at: Date }>

/**
 * 入口が使った再認証を、受け取ったtokenから読む。ほかのアカウントのもの、使っていないもの、期限の切れたもの、取り消した
 * ものは null を返す。`guards` は、同じ再認証が今も使えることを確かめる文で、守りたい書き込みと同じバッチに並べる。
 */
export class ReadUsedStepUpGrant {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const tokenHash = await new SystemSecretValue({ value: props.token }).hash()

    if (tokenHash instanceof Error) {
      return tokenHash
    }

    const current = this.current({ accountId: props.accountId, tokenHash, at: props.at })

    try {
      const row = await current.get()

      if (row === undefined) {
        return null
      }

      return {
        id: row.id,
        guards: [
          toD1Statement(
            this.c.env.DB,
            abortUnless({
              database: this.c.var.database,
              condition: exists(current),
              reason: "system_human_authorization_changed",
            }),
          ),
        ],
      }
    } catch (cause) {
      return new Error("used step-up grant is unavailable", { cause })
    }
  }

  /** 消費した再認証を、別の読み書きと一緒に照合する条件。 */
  current(props: Readonly<{ accountId: string; tokenHash: string; at: Date }>) {
    const now = sql`max(${props.at.getTime()}, round((julianday('now')-2440587.5)*86400000))`

    return this.c.var.database
      .select({ id: grants.id })
      .from(grants)
      .where(
        and(
          eq(grants.accountId, props.accountId),
          eq(grants.tokenHash, props.tokenHash),
          sql`${grants.issuedAt} <= ${props.at.getTime()} AND ${grants.lastUsedAt} <= ${now} AND ${now} < ${grants.expiresAt}`,
          isNull(grants.revokedAt),
        ),
      )
  }
}
