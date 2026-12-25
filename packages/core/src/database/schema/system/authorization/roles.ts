import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/** namespaced permissionを束ねるSystem Role。permission vocabulary自体は各contextが所有する。 */
export const systemIamRoles = sqliteTable(
  "system_iam_roles",
  {
    id: text("id").primaryKey(),
    /** UUID の主キーへ移す前の主キー。移行前の記録を現在の行へ辿るために残す。 */
    legacyId: text("legacy_id").unique(),
    key: text("key").notNull(),
    kind: text("kind", { enum: ["managed", "custom"] }).notNull(),
    name: text("name").notNull(),
    description: text("description"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    /** null はglobal、値ありはそのresource typeへだけ割当可能。 */
    resourceType: text("resource_type"),
  },
  (table) => [
    uniqueIndex("system_iam_roles_key_uniq").on(table.key),
    check("system_iam_roles_key_length", sql`length(${table.key}) BETWEEN 3 AND 100`),
    check("system_iam_roles_kind", sql`${table.kind} IN ('managed', 'custom')`),
    check(
      "system_iam_roles_resource_type_length",
      sql`${table.resourceType} IS NULL OR length(${table.resourceType}) BETWEEN 3 AND 100`,
    ),
    check("system_iam_roles_name_length", sql`length(${table.name}) BETWEEN 1 AND 100`),
    check(
      "system_iam_roles_description_length",
      sql`${table.description} IS NULL OR length(${table.description}) BETWEEN 1 AND 1000`,
    ),
    check("system_iam_roles_chronology", sql`${table.updatedAt} >= ${table.createdAt}`),
  ],
)

export const systemIamRolePermissions = sqliteTable(
  "system_iam_role_permissions",
  {
    id: text("id")
      .primaryKey()
      .notNull()
      .$defaultFn(() => crypto.randomUUID()),
    roleId: text("role_id")
      .notNull()
      .references(() => systemIamRoles.id, { onDelete: "cascade" }),
    permissionKey: text("permission_key").notNull(),
  },
  (table) => [
    unique("system_iam_role_permissions_role_permission_uniq").on(
      table.roleId,
      table.permissionKey,
    ),
    check(
      "system_iam_role_permissions_key_length",
      sql`length(${table.permissionKey}) BETWEEN 3 AND 100`,
    ),
  ],
)
/** AccountEntityへRoleをglobalまたはopaque resource単位で割り当てる。 */
export const systemRoleBindings = sqliteTable(
  "system_role_bindings",
  {
    id: text("id").primaryKey(),
    /** UUID の主キーへ移す前の主キー。移行前の記録を現在の行へ辿るために残す。 */
    legacyId: text("legacy_id").unique(),
    accountId: text("account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    roleId: text("role_id")
      .notNull()
      .references(() => systemIamRoles.id, { onDelete: "restrict" }),
    resourceType: text("resource_type"),
    resourceId: text("resource_id"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    uniqueIndex("system_role_bindings_active_uniq")
      .on(
        table.accountId,
        table.roleId,
        sql`coalesce(${table.resourceType}, '')`,
        sql`coalesce(${table.resourceId}, '')`,
      )
      .where(sql`${table.revokedAt} IS NULL`),
    index("system_role_bindings_account_idx").on(table.accountId, table.createdAt),
    index("system_role_bindings_role_idx").on(table.roleId, table.createdAt),
    index("system_role_bindings_resource_idx").on(table.resourceType, table.resourceId),
    check(
      "system_role_bindings_resource_pair",
      sql`(${table.resourceType} IS NULL AND ${table.resourceId} IS NULL) OR (
        ${table.resourceType} IS NOT NULL AND ${table.resourceId} IS NOT NULL
        AND length(${table.resourceType}) BETWEEN 3 AND 100
        AND length(${table.resourceId}) BETWEEN 1 AND 255
      )`,
    ),
    check(
      "system_role_bindings_chronology",
      sql`${table.revokedAt} IS NULL OR ${table.revokedAt} >= ${table.createdAt}`,
    ),
  ],
)

/** グループへ付けた System Role。グループの正本は別の表が持ち、`system_group_members` のviewで一員と結ぶ。 */
export const systemGroupRoleBindings = sqliteTable(
  "system_group_role_bindings",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id").notNull(),
    roleId: text("role_id")
      .notNull()
      .references(() => systemIamRoles.id, { onDelete: "restrict" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    uniqueIndex("system_group_role_bindings_active_uniq")
      .on(table.groupId, table.roleId)
      .where(sql`${table.revokedAt} IS NULL`),
    index("system_group_role_bindings_group_idx").on(table.groupId),
    index("system_group_role_bindings_role_idx").on(table.roleId),
    check(
      "system_group_role_bindings_group_length",
      sql`length(${table.groupId}) BETWEEN 1 AND 128`,
    ),
    check(
      "system_group_role_bindings_chronology",
      sql`${table.revokedAt} IS NULL OR ${table.revokedAt} >= ${table.createdAt}`,
    ),
  ],
)
