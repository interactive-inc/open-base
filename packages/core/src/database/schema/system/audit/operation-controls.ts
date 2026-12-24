import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"

/**
 * 操作の入口が当てた危険度と統制の記録。追記だけで、実行の前の許可と後の結果、拒否を残す。
 * 制約とtriggerは `0036_operation_controls.sql` が持つ。
 */
export const systemOperationControls = sqliteTable("system_operation_controls", {
  id: text("id").primaryKey(),
  requestId: text("request_id").notNull(),
  phase: text("phase").notNull(),
  operation: text("operation").notNull(),
  feature: text("feature"),
  level: text("level").notNull(),
  principalKind: text("principal_kind").notNull(),
  actorAccountId: text("actor_account_id").references(() => systemAccounts.id, {
    onDelete: "restrict",
  }),
  stepUp: text("step_up").notNull(),
  approval: text("approval").notNull(),
  reasonCode: text("reason_code"),
  status: integer("status"),
  targetJson: text("target_json").notNull(),
  recordedAt: integer("recorded_at").notNull(),
})
