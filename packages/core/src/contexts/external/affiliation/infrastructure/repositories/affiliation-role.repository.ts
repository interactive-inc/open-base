import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { affiliationRoleRevisions as roles } from "@open-base/core/database/schema/external/affiliation"
import { AffiliationRoleChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-role-change.value"
import { AffiliationRoleEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-role.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  affiliation_id: z.string(),
  role: z.enum(["drafter", "approver", "influencer", "user"]),
  evidence: z.enum(["business_card", "self_reported", "inferred", "meeting", "document", "other"]),
  checked_on: z.string(),
  status: z.enum(["active", "retracted"]),
  reason: z.string().optional(),
})

const storage = { table: roles, target: "affiliation_role" }

type AffiliationRoleQuery = Omit<CatalogQuery, "search">

export class AffiliationRoleRepository {
  constructor(private readonly c: Context) {}

  /** 所属の役割の版を一覧する。記録した人は各版の `actor_account_id` で返す。 */
  list(affiliationId: string, query: AffiliationRoleQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.affiliation_id') = ${affiliationId}`,
      },
      { ...query, search: undefined },
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(roles, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 同じ所属の別の記録が、同じ役割を取り下げずに持っているか。 */
  async isRoleTaken(affiliationId: string, role: string, id: string) {
    const result = (
      await this.c.env.DB.batch<{ taken: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT EXISTS (
          SELECT 1 FROM ${roles} other
          WHERE other.record_id != ${id}
            AND json_extract(other.snapshot_json, '$.affiliation_id') = ${affiliationId}
            AND json_extract(other.snapshot_json, '$.role') = ${role}
            AND other.revision = (SELECT max(v.revision) FROM ${roles} v WHERE v.record_id = other.record_id)
            AND json_extract(other.snapshot_json, '$.status') = 'active'
        ) AS taken`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.taken === 1
  }

  save(role: AffiliationRoleEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(role),
      key,
    })
  }

  /** 所属の役割を全ての版ごと消し、消したことを同じバッチで監査に残す。別の所属の役割は無いものとして扱う。 */
  delete(command: RevisionToDelete, affiliationId: string) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${roles.snapshotJson}, '$.affiliation_id') = ${affiliationId}`,
    })
  }

  private toRow(role: AffiliationRoleEntity): z.infer<typeof rowSchema> {
    return {
      id: role.id,
      expected_revision: role.version.expected_revision,
      affiliation_id: role.version.affiliation_id,
      role: role.version.role,
      evidence: role.version.evidence,
      checked_on: role.version.checked_on,
      status: role.version.status,
      reason: role.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new AffiliationRoleEntity({
      version: new AffiliationRoleChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
