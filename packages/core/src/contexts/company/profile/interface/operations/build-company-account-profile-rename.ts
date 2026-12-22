import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { CompanyAccountProfileEntity } from "@open-base/core/company/profile/domain/entities/company-account-profile.entity"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

/** Account の更新と同じ D1 batch へ載せる、表示名を Account 名へ揃える文を返す公開境界。 */
export class BuildCompanyAccountProfileRename {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(input: Readonly<{ accountId: string; name: string; now: Date }>): D1PreparedStatement {
    const displayName = CompanyAccountProfileEntity.displayNameFromAccount(
      input.name,
      null,
      input.accountId,
    )
    const timestamp = input.now.getTime()

    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO company_account_profiles (
         organization_id, account_id, display_name, created_at, updated_at
       ) VALUES (${COMPANY_DEFAULT_ORGANIZATION_ID}, ${input.accountId}, ${displayName}, ${timestamp}, ${timestamp})
       ON CONFLICT (organization_id, account_id)
       DO UPDATE SET display_name = ${displayName}, updated_at = ${timestamp}`,
    )
  }
}
