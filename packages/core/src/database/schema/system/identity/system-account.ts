import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { sql } from "drizzle-orm"
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

/** 上位contextを知らない、portableなSystem AccountEntity永続化契約。 */
export const systemAccounts = sqliteTable(
  "system_accounts",
  {
    id: text("id").primaryKey().$type<AccountIdValue["value"]>(),
    /** 主キーを UUID へ移す前の値。移行前の記録を現在の行へ辿るために残す。 */
    legacyId: text("legacy_id").unique(),
    status: text("status").notNull().$type<"active" | "suspended" | "locked">(),
    tokenVersion: integer("token_version").notNull().default(0),
    closedAt: integer("closed_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    check("system_accounts_id_length", sql`length(${table.id}) BETWEEN 1 AND 255`),
    check("system_accounts_status", sql`${table.status} IN ('active', 'suspended', 'locked')`),
    check("system_accounts_token_version", sql`${table.tokenVersion} >= 0`),
    check(
      "system_accounts_closed_chronology",
      sql`${table.closedAt} IS NULL OR ${table.closedAt} >= ${table.createdAt}`,
    ),
    check("system_accounts_chronology", sql`${table.updatedAt} >= ${table.createdAt}`),
  ],
)
