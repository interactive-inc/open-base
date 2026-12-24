import { relations } from "drizzle-orm"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import {
  systemIdentityBindings,
  systemIdentityProfiles,
  systemPasswordCredentials,
} from "@open-base/core/database/schema/system/identity/system-core"
import {
  systemIamRolePermissions,
  systemIamRoles,
  systemRoleBindings,
} from "@open-base/core/database/schema/system/authorization/roles"

export const systemAccountsRelations = relations(systemAccounts, (helpers) => ({
  identities: helpers.many(systemIdentityBindings),
  roleBindings: helpers.many(systemRoleBindings),
}))

export const systemIdentityBindingsRelations = relations(systemIdentityBindings, (helpers) => ({
  account: helpers.one(systemAccounts, {
    fields: [systemIdentityBindings.accountId],
    references: [systemAccounts.id],
  }),
  profile: helpers.one(systemIdentityProfiles, {
    fields: [systemIdentityBindings.id],
    references: [systemIdentityProfiles.identityId],
  }),
  passwordCredential: helpers.one(systemPasswordCredentials, {
    fields: [systemIdentityBindings.id],
    references: [systemPasswordCredentials.identityId],
  }),
}))

export const systemIamRolesRelations = relations(systemIamRoles, (helpers) => ({
  bindings: helpers.many(systemRoleBindings),
  rolePermissions: helpers.many(systemIamRolePermissions),
}))

export const systemIamRolePermissionsRelations = relations(systemIamRolePermissions, (helpers) => ({
  role: helpers.one(systemIamRoles, {
    fields: [systemIamRolePermissions.roleId],
    references: [systemIamRoles.id],
  }),
}))

export const systemRoleBindingsRelations = relations(systemRoleBindings, (helpers) => ({
  account: helpers.one(systemAccounts, {
    fields: [systemRoleBindings.accountId],
    references: [systemAccounts.id],
  }),
  role: helpers.one(systemIamRoles, {
    fields: [systemRoleBindings.roleId],
    references: [systemIamRoles.id],
  }),
}))
