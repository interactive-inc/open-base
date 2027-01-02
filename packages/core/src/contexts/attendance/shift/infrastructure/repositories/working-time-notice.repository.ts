import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  workingTimeNoticeRevisions as notices,
  shiftCatalogRevisions as shifts,
} from "@open-base/core/database/schema/attendance/shift"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { WorkingTimeNoticeEntity } from "@open-base/core/attendance/shift/domain/entities/working-time-notice.entity"

const storage = { table: notices, target: "working_time_notice" }

export class WorkingTimeNoticeRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery & Readonly<{ employee_id?: string; month?: string }>) {
    return this.c.var.revisions.read<WorkingTimeNoticeEntity>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`1 ${query.employee_id ? sql`AND json_extract(current.snapshot_json,'$.employee_id')=${query.employee_id}` : sql``} ${query.month ? sql`AND json_extract(current.snapshot_json,'$.month')=${query.month}` : sql``}`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(notices, { id, key, compare: "latest" })

    return {
      current: loaded.current
        ? new WorkingTimeNoticeEntity(JSON.parse(loaded.current.snapshot_json))
        : null,
      replay: loaded.replay
        ? new WorkingTimeNoticeEntity(JSON.parse(loaded.replay.snapshot_json))
        : null,
    }
  }

  save(record: WorkingTimeNoticeEntity, key: string) {
    // 月内の追加、訂正と取消のいずれも検出する。取消の記録だけは勤務の訂正後も可能。
    const proof = batchGuard(
      this.c.env.DB,
      sql`
 (SELECT json_group_array(json_array(record_id,revision)) FROM (
 SELECT s.record_id,s.revision FROM ${shifts} s
 WHERE json_extract(s.snapshot_json,'$.employee_id')=${record.employee_id}
 AND json_extract(s.snapshot_json,'$.business_date') BETWEEN ${record.month + "-01"} AND ${record.month + "-31"}
 AND json_extract(s.snapshot_json,'$.status')<>'void'
 AND s.revision=(SELECT max(revision) FROM ${shifts} WHERE record_id=s.record_id)
 ORDER BY json_extract(s.snapshot_json,'$.business_date'),s.record_id
 ))=${JSON.stringify(record.shifts.map((shift) => [shift.id, shift.revision]))}
 `,
    )

    return this.c.var.revisions.save(storage, {
      command: record,
      key,
      references: record.status === "voided" ? [] : [proof],
    })
  }
}
