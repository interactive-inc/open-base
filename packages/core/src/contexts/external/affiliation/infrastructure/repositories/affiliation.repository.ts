import { z } from "zod"
import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  person_id: z.string(),
  organization_id: z.string(),
  department_id: z.string().nullable(),
  department_name: z.string().nullable().optional(),
  title: z.string().nullable(),
  starts_on: z.string().nullable(),
  ends_on: z.string().nullable(),
  ending: z
    .discriminatedUnion("type", [
      z.strictObject({ type: z.literal("left") }),
      z.strictObject({ type: z.literal("transferred"), next_id: z.string() }),
      z.strictObject({ type: z.literal("unknown") }),
    ])
    .nullable(),
  status: z.enum(["active", "voided"]),
  reason: z.string().optional(),
})

/** 一人の人物について一度に読む所属の上限。期間の重なりと異動先の検査は人物の所属をすべて読む。 */
const MAX_PERSON_AFFILIATIONS = 200

const storage = { table: affiliations, target: "affiliation" }

type AffiliationQuery = CatalogQuery &
  Readonly<{ person_id?: string; organization_id?: string; department_id?: string }>

export class AffiliationRepository {
  constructor(private readonly c: Context) {}

  /** 所属の版を一覧する。人物、組織、部署で絞り、検索語は役職に一致させる。読んだ識別子と版を監査に残す。 */
  list(query: AffiliationQuery) {
    const page = omitKeys(query, ["person_id", "organization_id", "department_id"])

    const filters: SQL[] = [
      ...(query.person_id === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.person_id') = ${query.person_id}`]),
      ...(query.organization_id === undefined
        ? []
        : [
            sql`json_extract(current.snapshot_json, '$.organization_id') = ${query.organization_id}`,
          ]),
      ...(query.department_id === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.department_id') = ${query.department_id}`]),
    ]

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.title'), '')), lower(${search})) > 0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(affiliations, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 人物のすべての所属の最新の版を読む。上限を超える人物では `affiliation_limit` の失敗を返す。 */
  async readOfPerson(personId: string) {
    const latest = alias(affiliations, "latest")

    const newest = new QueryBuilder()
      .select({ revision: sql<number>`max(${latest.revision})` })
      .from(latest)
      .where(eq(latest.recordId, affiliations.recordId))

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ snapshot_json: affiliations.snapshotJson })
            .from(affiliations)
            .where(
              and(
                sql`json_extract(${affiliations.snapshotJson}, '$.person_id') = ${personId}`,
                eq(affiliations.revision, newest),
              ),
            )
            .limit(MAX_PERSON_AFFILIATIONS + 1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const rows = result?.results ?? []

    if (rows.length > MAX_PERSON_AFFILIATIONS) {
      return new ConflictError("affiliation_limit")
    }

    return rows.map((row) => this.restore(row))
  }

  /** 所属の最新の版の状態。記録が無ければ null。 */
  async readStatus(id: string) {
    const result = (
      await this.c.env.DB.batch<{ status: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT json_extract(snapshot_json, '$.status') AS status FROM ${affiliations}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const status = result?.results[0]?.status

    return status === "active" || status === "voided" ? status : null
  }

  save(affiliation: AffiliationEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(affiliation),
      key,
    })
  }

  /**
   * 所属を全ての版ごと消し、消したことを同じバッチで監査に残す。役割とメモが指す所属と、別の所属が異動先として指す所属は
   * trigger が拒否し、連絡先からの参照はユースケースが先に確かめる。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  private toRow(affiliation: AffiliationEntity): z.infer<typeof rowSchema> {
    return {
      id: affiliation.id,
      expected_revision: affiliation.version.expected_revision,
      person_id: affiliation.version.person_id,
      organization_id: affiliation.version.organization_id,
      department_id: affiliation.version.department_id,
      department_name: affiliation.version.department_name,
      title: affiliation.version.title,
      starts_on: affiliation.version.starts_on,
      ends_on: affiliation.version.ends_on,
      ending: affiliation.version.ending,
      status: affiliation.version.status,
      reason: affiliation.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new AffiliationEntity({
      version: new AffiliationChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
