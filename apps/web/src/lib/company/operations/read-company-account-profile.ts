import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyAccountDisplayNameProjectionAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/company-account-display-name-projection.adapter"
import { companyAccountProfiles } from "@open-base/core/database/schema/company/profile/profiles"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { and, eq, sql } from "drizzle-orm"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

export type CompanyAccountProfile = Readonly<{
  /** 会社の正本から解決した表示名。projection を渡さないとき、または解決できなければ null。 */
  name: string | null
  /** Account に保存している表示名。改名の対象はこの値。 */
  storedDisplayName: string
  updatedAt: number
}>

/** 既定の組織での Account の表示名を読む公開境界。行が無ければ undefined。 */
export async function readCompanyAccountProfile(
  c: Context,
  input: Readonly<{
    accountId: AccountId
    /** 表示名を会社の正本から解決する時点。保存値だけが要るときは渡さない。 */
    projection?: Readonly<{ now: Date; timeZone: string | undefined }>
  }>,
): Promise<CompanyAccountProfile | undefined> {
  const [row] = await c.var.database
    .select({
      name:
        input.projection === undefined
          ? sql<string | null>`NULL`
          : new CompanyAccountDisplayNameProjectionAdapter(c).project(
              input.projection,
              companyAccountProfiles,
            ),
      storedDisplayName: companyAccountProfiles.displayName,
      updatedAt: companyAccountProfiles.updatedAt,
    })
    .from(companyAccountProfiles)
    .where(
      and(
        eq(companyAccountProfiles.organizationId, COMPANY_DEFAULT_ORGANIZATION_ID),
        eq(companyAccountProfiles.accountId, input.accountId),
      ),
    )
    .limit(1)

  return row
}
