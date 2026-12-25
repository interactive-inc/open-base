import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { integer, sqliteView, text } from "drizzle-orm/sqlite-core"

/** アカウントに付いたロール。本人への割り当ては `group_id` が `null`、グループへの割り当ては今の一員の数だけ並ぶ。 */
export const systemAccountRoleBindings = sqliteView("system_account_role_bindings", {
  id: text("id").notNull(),
  accountId: text("account_id").notNull().$type<AccountIdValue["value"]>(),
  groupId: text("group_id"),
  roleId: text("role_id").notNull(),
  resourceType: text("resource_type"),
  resourceId: text("resource_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
}).existing()
