import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { meetingCatalogRevisions } from "@open-base/core/database/schema/talent/meeting"
import { MeetingChangeValue } from "@open-base/core/talent/meeting/domain/values/meeting-change.value"
import { MeetingEntity } from "@open-base/core/talent/meeting/domain/entities/meeting.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: meetingCatalogRevisions, target: null }

/** 保存した版のJSONの形。`command` は受け取った変更で、ほかの項目は検索のために並べて置く。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  employee_id: z.string(),
  command: z.strictObject({
    id: z.string(),
    expected_revision: z.number(),
    reason: z.string().optional(),
    name: z.string(),
    partner_id: z.string(),
    action: z.enum(["schedule", "reschedule", "record", "amend", "cancel"]),
    starts_at: z.string(),
    ends_at: z.string(),
    notes: z.string().nullable(),
    follow_up: z.string().nullable(),
  }),
  name: z.string(),
  partner_id: z.string(),
  status: z.enum(["scheduled", "recorded", "cancelled"]),
})

/** 面談の版を保存する。 */
export class MeetingRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は名称のほか、状態と相手の従業員の識別子に一致させる。 */
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.partner_id')=${search}`,
        scope: sql`(json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId} OR json_extract(snapshot_json,'$.partner_id')=${this.c.var.revisions.employeeId})`,
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。他の人の記録は無いものとして扱う。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(storage.table, {
      id,
      key,
      compare: "latest",
      owner: sql`json_extract(${storage.table.snapshotJson}, '$.employee_id') = ${this.c.var.revisions.employeeId}`,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(entity: MeetingEntity, key: string) {
    if (entity.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(entity), key })
  }

  /** 作成した人の面談を全ての版ごと消す。相手と他の人の面談は無いものとして扱う。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${meetingCatalogRevisions.snapshotJson},'$.employee_id')=${this.c.var.revisions.employeeId}`,
    })
  }

  private toRow(entity: MeetingEntity): z.infer<typeof rowSchema> {
    return {
      id: entity.id,
      expected_revision: entity.version.expected_revision,
      employee_id: entity.employeeId,
      command: {
        id: entity.id,
        expected_revision: entity.version.expected_revision,
        name: entity.version.name,
        partner_id: entity.version.partner_id,
        action: entity.version.action,
        starts_at: entity.version.starts_at,
        ends_at: entity.version.ends_at,
        notes: entity.version.notes,
        follow_up: entity.version.follow_up,
        reason: entity.version.reason,
      },
      name: entity.version.name,
      partner_id: entity.version.partner_id,
      status: entity.status,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    const stored = rowSchema.parse(JSON.parse(row.snapshot_json))

    const entity = new MeetingEntity({
      version: new MeetingChangeValue(stored.command),
      employeeId: stored.employee_id,
    })

    if (
      stored.id !== entity.id ||
      stored.expected_revision !== entity.version.expected_revision ||
      stored.name !== entity.version.name ||
      stored.partner_id !== entity.version.partner_id ||
      stored.status !== entity.status
    ) {
      throw new Error("inconsistent meeting")
    }

    return entity
  }
}
