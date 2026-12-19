import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** 外部Identity tokenやMCP grantのjtiを原子的に記録してreplayを検知する。 */
export class RecordSystemIdentityLoginTokenAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async recordSystemIdentityLoginToken(
    input: Readonly<{ jti: string; expiresAt: Date; usedAt: Date }>,
  ): Promise<"recorded" | "replayed" | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_identity_login_tokens (jti, expires_at, used_at)
       VALUES (${input.jti}, ${input.expiresAt.getTime()}, ${input.usedAt.getTime()})
       ON CONFLICT(jti) DO NOTHING`,
      ).run()
      return result.meta.changes > 0 ? "recorded" : "replayed"
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to record System identity login token")
    }
  }
}
