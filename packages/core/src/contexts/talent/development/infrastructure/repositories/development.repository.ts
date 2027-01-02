import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { developmentCatalogRevisions } from "@open-base/core/database/schema/talent/development"
import { DevelopmentChangeValue } from "@open-base/core/talent/development/domain/values/development-change.value"
import { DevelopmentEntity } from "@open-base/core/talent/development/domain/entities/development.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: developmentCatalogRevisions, target: null }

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
    kind: z.enum(["skill", "qualification", "training"]),
    action: z.enum(["record", "enroll", "complete", "amend", "withdraw"]),
    on: z.string(),
    expires_on: z.string().nullable(),
    evidence: z.string().nullable(),
    level: z.number().nullable(),
  }),
  name: z.string(),
  kind: z.enum(["skill", "qualification", "training"]),
  status: z.enum(["recorded", "enrolled", "completed", "withdrawn"]),
})

/** 本人の育成の記録の版を保存する。 */
export class DevelopmentRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.kind')=${search}`,
        scope: sql`json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId}`,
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

    const latest = loaded.current ? this.restore(loaded.current) : null

    if (!loaded.replay && loaded.current && latest?.status === "completed") {
      // 修了後の訂正が続いた場合も、最後の受講中の版を基準にする。
      const on = await toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(snapshot_json,'$.command.on') AS enrolled_on
         FROM ${storage.table} WHERE record_id=${id} AND revision<${latest.revision}
         AND json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId}
         AND json_extract(snapshot_json,'$.status')='enrolled' ORDER BY revision DESC LIMIT 1`,
      ).first<string>("enrolled_on")

      return { replay: null, latest: this.restore(loaded.current, on) }
    }

    return { replay: loaded.replay ? this.restore(loaded.replay) : null, latest }
  }

  save(entity: DevelopmentEntity, key: string) {
    if (entity.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(entity), key })
  }

  /** 本人の育成の記録を全ての版ごと消す。他の人の記録は無いものとして扱う。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${storage.table.snapshotJson},'$.employee_id')=${this.c.var.revisions.employeeId}`,
    })
  }

  private toRow(entity: DevelopmentEntity): z.infer<typeof rowSchema> {
    return {
      id: entity.id,
      expected_revision: entity.version.expected_revision,
      employee_id: entity.employeeId,
      command: {
        id: entity.id,
        expected_revision: entity.version.expected_revision,
        name: entity.version.name,
        kind: entity.version.kind,
        action: entity.version.action,
        on: entity.version.on,
        expires_on: entity.version.expires_on,
        evidence: entity.version.evidence,
        level: entity.version.level,
        reason: entity.version.reason,
      },
      name: entity.version.name,
      kind: entity.version.kind,
      status: entity.status,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>, enrolledOn: string | null = null) {
    const stored = rowSchema.parse(JSON.parse(row.snapshot_json))

    const entity = new DevelopmentEntity({
      version: new DevelopmentChangeValue(stored.command),
      employeeId: stored.employee_id,
      status: stored.status,
      enrolledOn,
    })

    if (
      stored.id !== entity.id ||
      stored.expected_revision !== entity.version.expected_revision ||
      stored.name !== entity.version.name ||
      stored.kind !== entity.version.kind
    ) {
      throw new Error("inconsistent development")
    }

    return entity
  }
}
