import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { companyAccountProfiles } from "@open-base/core/database/schema/company/profile/profiles"
import { sql } from "drizzle-orm"
import { CompanyAccountProfileEntity } from "@open-base/core/company/profile/domain/entities/company-account-profile.entity"
import { CompanyAccountNameManagedByEmployeeError } from "@open-base/core/company/profile/domain/errors"
import { CompanyAccountProfileRenameGuardAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/company-account-profile-rename-guard.adapter"

type FindCompanyAccountProfileProps = Readonly<{
  organizationId: string
  accountId: string
}>

type CompanyAccountProfilePort = Readonly<{
  find: (
    props: FindCompanyAccountProfileProps,
  ) => Promise<CompanyAccountProfileEntity | null | Error>
  save: (profile: CompanyAccountProfileEntity) => Promise<void | Error>
}>

type CompanyAccountProfileRow = Readonly<{
  organization_id: string
  account_id: string
  display_name: string
  created_at: number
  updated_at: number
}>

/** company_account_profilesのD1永続化。 */
export class CompanyAccountProfileRepository implements CompanyAccountProfilePort {
  constructor(private readonly c: Context) {}

  async find(
    props: FindCompanyAccountProfileProps,
  ): Promise<CompanyAccountProfileEntity | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT organization_id, account_id, display_name, created_at, updated_at
           FROM ${companyAccountProfiles}
           WHERE organization_id = ${props.organizationId} AND account_id = ${props.accountId}`,
      ).first<CompanyAccountProfileRow>()

      if (row === null) {
        return null
      }

      return CompanyAccountProfileEntity.create({
        organizationId: row.organization_id,
        accountId: row.account_id,
        displayName: row.display_name,
        createdAt: new Date(row.created_at),
        updatedAt: new Date(row.updated_at),
      })
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read Company Account Profile")
    }
  }

  async save(profile: CompanyAccountProfileEntity): Promise<void | Error> {
    try {
      const guard = new CompanyAccountProfileRenameGuardAdapter(this.c).build(profile.accountId)

      const update = toD1Statement(
        this.c.env.DB,
        sql`UPDATE ${companyAccountProfiles}
           SET display_name = ${profile.displayName}, updated_at = ${profile.updatedAt.getTime()}
           WHERE organization_id = ${profile.organizationId} AND account_id = ${profile.accountId}`,
      )

      const results = await this.c.env.DB.batch([toD1Statement(this.c.env.DB, guard), update])

      return results.length === 2 &&
        results.every((result) => result.success) &&
        results[1]?.meta.changes === 1
        ? undefined
        : new Error("Company Account Profile does not exist")
    } catch (caught) {
      if (CompanyAccountProfileRenameGuardAdapter.isBlocked(caught)) {
        return new CompanyAccountNameManagedByEmployeeError({ cause: caught })
      }

      return caught instanceof Error ? caught : new Error("failed to write Company Account Profile")
    }
  }
}
