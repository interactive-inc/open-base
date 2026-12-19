import { sql } from "drizzle-orm"
import type { InferSelectModel } from "drizzle-orm"
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import {
  systemIamRoles,
  systemRoleBindings,
} from "@open-base/core/database/schema/system/authorization/roles"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-core"

export const systemAccountInvitations = sqliteTable(
  "system_account_invitations",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull(),
    email: text("subject"),
    roleId: text("role_id")
      .notNull()
      .references(() => systemIamRoles.id, { onDelete: "restrict" }),
    resourceType: text("resource_type"),
    resourceId: text("resource_id"),
    relatedResourceId: text("related_resource_id"),
    usedBy: text("accepted_by_account_id").references(() => systemAccounts.id, {
      onDelete: "restrict",
    }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("system_account_invitations_token_uniq").on(table.token),
    index("system_account_invitations_role_idx").on(table.roleId, table.createdAt),
    index("system_account_invitations_subject_idx").on(table.email, table.createdAt),
    index("system_account_invitations_resource_idx").on(table.resourceType, table.resourceId),
    check("system_account_invitations_id_length", sql`length(${table.id}) BETWEEN 1 AND 255`),
    check(
      "system_account_invitations_chronology",
      sql`${table.updatedAt} >= ${table.createdAt}
        AND ${table.expiresAt} >= ${table.createdAt}
        AND (${table.revokedAt} IS NULL OR ${table.revokedAt} >= ${table.createdAt})`,
    ),
    check(
      "system_account_invitations_resource_pair",
      sql`(${table.resourceType} IS NULL AND ${table.resourceId} IS NULL) OR (
        ${table.resourceType} IS NOT NULL AND ${table.resourceId} IS NOT NULL
        AND length(${table.resourceType}) BETWEEN 3 AND 100
        AND length(${table.resourceId}) BETWEEN 1 AND 255
      )`,
    ),
    check(
      "system_account_invitations_related_resource",
      sql`${table.relatedResourceId} IS NULL OR (
        ${table.resourceType} IS NOT NULL AND ${table.resourceId} IS NOT NULL
        AND length(${table.relatedResourceId}) BETWEEN 1 AND 255
      )`,
    ),
  ],
)

export type SystemAccountInvitationRow = InferSelectModel<typeof systemAccountInvitations>
/** AccountEntity・Identity・global root Bindingだけで完結するsingle-use bootstrap marker。 */

export const systemBootstrapState = sqliteTable(
  "system_bootstrap_state",
  {
    singleton: integer("singleton").primaryKey(),
    completedByAccountId: text("completed_by_account_id")
      .notNull()
      .unique()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    rootBindingId: text("root_binding_id")
      .notNull()
      .unique()
      .references(() => systemRoleBindings.id, { onDelete: "restrict" }),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [check("system_bootstrap_state_singleton", sql`${table.singleton} = 1`)],
)

export type SystemBootstrapStateRow = InferSelectModel<typeof systemBootstrapState>
/** パスキー招待。raw tokenは持たず、hashと有効期間だけを保存する。 */
