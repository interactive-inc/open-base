import type { SystemBatchJobStatus } from "@open-base/core/system/delivery/domain/schemas/batch/system-batch-job-status.schema"
import { sql } from "drizzle-orm"
import type { InferSelectModel } from "drizzle-orm"
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

/** 業務内容を解釈せず、非同期処理の実行状態だけを追跡する。 */
export const systemBatchJobs = sqliteTable(
  "system_batch_jobs",
  {
    id: text("id").primaryKey().notNull(),
    /** 主キーを UUID へ移す前の整数の主キー。移行前の記録を現在の行へ辿るために残す。 */
    legacyId: text("legacy_id").unique(),
    name: text("name").notNull(),
    status: text("status").notNull().$type<SystemBatchJobStatus>(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    message: text("message"),
  },
  (table) => [
    index("system_batch_jobs_status_idx").on(table.status, table.id),
    check("system_batch_jobs_name_length", sql`length(${table.name}) BETWEEN 1 AND 200`),
    check("system_batch_jobs_status", sql`${table.status} IN ('running', 'completed', 'failed')`),
    check(
      "system_batch_jobs_chronology",
      sql`${table.finishedAt} IS NULL OR ${table.startedAt} IS NULL OR ${table.finishedAt} >= ${table.startedAt}`,
    ),
  ],
)

export type SystemBatchJobRow = InferSelectModel<typeof systemBatchJobs>
