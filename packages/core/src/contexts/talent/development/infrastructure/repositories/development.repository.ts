import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { developmentCatalogRevisions } from "@open-base/core/database/schema/talent/development"
import type { DevelopmentEntity } from "@open-base/core/talent/development/domain/entities/development.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: developmentCatalogRevisions, target: null }

const label = z.string().trim().min(1).max(200)

/** 版に残した依頼。 */
const commandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    reason: z.string().trim().min(1).max(500).optional(),
    name: label,
    kind: z.enum(["skill", "qualification", "training"]),
    action: z.enum(["record", "enroll", "complete", "amend", "withdraw"]),
    on: z.iso.date(),
    expires_on: z.iso.date().nullable(),
    evidence: label.nullable(),
    level: z.number().int().min(1).max(5).nullable(),
  })
  .refine(
    (c) =>
      (!c.expires_on || c.on < c.expires_on) &&
      (c.kind === "qualification" || !c.expires_on) &&
      (c.kind === "skill") === (c.level !== null) &&
      (c.kind !== "qualification" || !!c.evidence),
  )

/** 保存した一つの版。 */
const recordSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: commandSchema,
  name: z.string(),
  kind: z.enum(["skill", "qualification", "training"]),
  status: z.enum(["recorded", "enrolled", "completed", "withdrawn"]),
})

type DevelopmentRecord = z.infer<typeof recordSchema>

export class DevelopmentRepository {
  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<DevelopmentRecord>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.kind')=${search}`,
        scope: sql`json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId}`,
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
  save(entity: DevelopmentEntity, key: string) {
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
        kind: entity.kind,
        action: entity.action,
        on: entity.on,
        expires_on: entity.expiresOn,
        evidence: entity.evidence,
        level: entity.level,
        reason: entity.reason,
      },
      name: entity.name,
      kind: entity.kind,
      status: entity.status,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
    })
  }
  /** 本人の育成の記録を全ての版ごと消す。他の人の記録は無いものとして扱う。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${storage.table.snapshotJson},'$.employee_id')=${this.c.var.revisions.employeeId}`,
    })
  }
}
