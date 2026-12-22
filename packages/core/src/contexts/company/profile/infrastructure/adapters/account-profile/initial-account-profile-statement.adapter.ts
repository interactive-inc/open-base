import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { companyAccountProfiles } from "@open-base/core/database/schema/company/profile/profiles"
import { sql } from "drizzle-orm"

/** Accountの発行と同じbatchへ入れる、会社上の表示名の初期保存のstatementを返す。 */
export class InitialAccountProfileStatementAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(
    input: Readonly<{ organizationId: string; accountId: string; displayName: string; at: number }>,
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${companyAccountProfiles}
               (organization_id, account_id, display_name, created_at, updated_at)
             VALUES (${input.organizationId}, ${input.accountId}, ${input.displayName}, ${input.at}, ${input.at})`,
    )
  }
}
