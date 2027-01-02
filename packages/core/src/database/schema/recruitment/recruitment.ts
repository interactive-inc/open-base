import { sql } from "drizzle-orm"
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"

const revisionColumns = () => ({
  recordId: text("record_id").notNull(),
  revision: integer("revision").notNull(),
  actorAccountId: text("actor_account_id")
    .notNull()
    .references(() => systemAccounts.id, { onDelete: "restrict" }),
  requestId: text("request_id").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  recordedAt: text("recorded_at").notNull(),
  snapshotJson: text("snapshot_json").notNull(),
})

/** 求人の版。明示する労働条件、選考の段階、選考に関わる人、消去までの日数を持つ。 */
export const recruitmentPostingRevisions = sqliteTable(
  "recruitment_posting_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)

/** 候補者と応募の版。候補者の個人情報を含むため、消去の記録がある候補者の版だけを削除できる。 */
export const recruitmentApplicationRevisions = sqliteTable(
  "recruitment_application_revisions",
  revisionColumns(),
  (t) => [
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
    index("recruitment_application_candidate").on(
      sql`json_extract(${t.snapshotJson}, '$.candidate_id')`,
    ),
    index("recruitment_application_posting").on(
      sql`json_extract(${t.snapshotJson}, '$.posting_id')`,
    ),
    uniqueIndex("recruitment_application_handover")
      .on(sql`json_extract(${t.snapshotJson}, '$.handover.employee_id')`)
      .where(sql`json_extract(${t.snapshotJson}, '$.change.type') = 'handed_over'`),
  ],
)

/** 候補者の消去。消去した事実と、対象の候補者と応募の識別子だけを残す。 */
export const recruitmentErasures = sqliteTable(
  "recruitment_erasures",
  {
    candidateId: text("candidate_id").primaryKey(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    requestId: text("request_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    erasedAt: text("erased_at").notNull(),
    basis: text("basis").notNull(),
    applicationIdsJson: text("application_ids_json").notNull(),
    approvalNumber: integer("approval_number"),
  },
  (t) => [unique().on(t.actorAccountId, t.idempotencyKey)],
)
