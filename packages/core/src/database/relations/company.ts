import { relations } from "drizzle-orm"
import { companyAccountProfiles } from "@open-base/core/database/schema/company/profile/profiles"
import { companyOrganizations } from "@open-base/core/database/schema/company/revision"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/**
 * Company が所有する table の Drizzle relations。上流 context の table への関係は、その table を参照できる
 * この context 側で宣言する（Drizzle は同じ table への relations を合成する）。API root の schema 合成が全 context 分を束ねる。
 */
export const systemAccountsCompanyRelations = relations(systemAccounts, (helpers) => {
  return {
    companyProfiles: helpers.many(companyAccountProfiles),
  }
})

export const companyOrganizationsRelations = relations(companyOrganizations, (helpers) => {
  return {
    accountProfiles: helpers.many(companyAccountProfiles),
  }
})

export const companyAccountProfilesRelations = relations(companyAccountProfiles, (helpers) => {
  return {
    organization: helpers.one(companyOrganizations, {
      fields: [companyAccountProfiles.organizationId],
      references: [companyOrganizations.id],
    }),
    account: helpers.one(systemAccounts, {
      fields: [companyAccountProfiles.accountId],
      references: [systemAccounts.id],
    }),
  }
})
