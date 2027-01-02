import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"

/** 購読の配信先と署名鍵は暗号化して保持する。カーソルは配信成功時だけ先へ進む。 */
export const systemMcpEventSubscriptions = sqliteTable(
  "system_mcp_event_subscriptions",
  {
    id: text("id").primaryKey().notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    eventName: text("event_name").notNull(),
    envelope: text("envelope").notNull(),
    expiresAt: integer("expires_at").notNull(),
    cursor: integer("cursor").notNull(),
    generation: integer("generation").notNull(),
    nextAt: integer("next_at").notNull(),
    attempts: integer("attempts").notNull(),
    lease: text("lease"),
    leaseUntil: integer("lease_until"),
    status: text("status", { enum: ["active", "stopped"] }).notNull(),
  },
  (table) => [index("system_mcp_event_subscriptions_due_idx").on(table.status, table.nextAt)],
)
