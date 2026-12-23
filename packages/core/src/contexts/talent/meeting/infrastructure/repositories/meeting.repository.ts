import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { meetingCatalogRevisions } from "@open-base/core/database/schema/talent/meeting"
import type { MeetingEntity } from "@open-base/core/talent/meeting/domain/entities/meeting.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: meetingCatalogRevisions, target: null }

const label = z.string().trim().min(1).max(200)

/** 版に残した依頼。 */
const commandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    reason: z.string().trim().min(1).max(500).optional(),
    name: label,
    partner_id: z.uuid().lowercase(),
    action: z.enum(["schedule", "reschedule", "record", "amend", "cancel"]),
    starts_at: z.iso.datetime({ precision: 3 }),
    ends_at: z.iso.datetime({ precision: 3 }),
    notes: z.string().trim().min(1).max(5000).nullable(),
    follow_up: z.iso.date().nullable(),
  })
  .refine(
    (c) =>
      c.starts_at < c.ends_at &&
      (["record", "amend"].includes(c.action) ? !!c.notes : !c.notes && !c.follow_up),
  )

/** 保存した一つの版。 */
const recordSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: commandSchema,
  name: z.string(),
  partner_id: z.uuid(),
  status: z.enum(["scheduled", "recorded", "cancelled"]),
})

type MeetingRecord = z.infer<typeof recordSchema>

export class MeetingRepository {
  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<MeetingRecord>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.survey_id')=${search}`,
        scope: sql`(json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId} OR json_extract(snapshot_json,'$.partner_id')=${this.c.var.revisions.employeeId})`,
      },
      query,
    )
  }
  load(id: string, key: string) {
    return this.c.var.revisions.loadEmployee(
      storage.table,
      this.c.var.revisions.employeeId,
      id,
      key,
      (value) => recordSchema.parse(value),
    )
  }
  save(entity: MeetingEntity, key: string) {
    if (entity.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

    const command = {
      id: entity.id,
      expected_revision: entity.baseRevision,
      employee_id: entity.employeeId,
      command: {
        id: entity.id,
        expected_revision: entity.baseRevision,
        name: entity.name,
        partner_id: entity.partnerId,
        action: entity.action,
        starts_at: entity.startsAt,
        ends_at: entity.endsAt,
        notes: entity.notes,
        follow_up: entity.followUp,
        reason: entity.reason,
      },
      name: entity.name,
      partner_id: entity.partnerId,
      status: entity.status,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
    })
  }
  /** 作成した人の面談を全ての版ごと消す。相手と他の人の面談は無いものとして扱う。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${meetingCatalogRevisions.snapshotJson},'$.employee_id')=${this.c.var.revisions.employeeId}`,
    })
  }
}
