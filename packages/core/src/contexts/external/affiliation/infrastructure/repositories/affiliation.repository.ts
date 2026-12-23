import { z } from "zod"
import { affiliationRules } from "@open-base/core/external/affiliation/lib/affiliation-rules"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation"
import type { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const recordSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    person_id: id,
    organization_id: id,
    department_id: id.nullable(),
    title: z.string().trim().min(1).max(200).nullable(),
    starts_on: date,
    ends_on: date.nullable(),
    ending: z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("left") }),
        z.strictObject({ type: z.literal("transferred"), next_id: id }),
        z.strictObject({ type: z.literal("unknown") }),
      ])
      .nullable(),
    status: z.enum(["active", "voided"]),
    reason,
  })
  .refine(affiliationRules.isWellFormedAffiliation, "invalid affiliation period")

type AffiliationRecord = z.infer<typeof recordSchema>

const storage = { table: affiliations, target: "affiliation" }
const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

type AffiliationQuery = CatalogQuery &
  Readonly<{ person_id?: string; organization_id?: string; department_id?: string }>

export class AffiliationRepository {
  constructor(private readonly c: Context) {}

  /** 所属の版を一覧する。人物、組織、部署で絞り、検索語は役職に一致させる。読んだ識別子と版を監査に残す。 */
  list(query: AffiliationQuery) {
    const person_id = query.person_id
    const organization_id = query.organization_id
    const department_id = query.department_id
    const page = omitKeys(query, ["person_id", "organization_id", "department_id"])

    const filters: SQL[] = [
      ...(person_id === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.person_id') = ${person_id}`]),
      ...(organization_id === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.organization_id') = ${organization_id}`]),
      ...(department_id === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.department_id') = ${department_id}`]),
    ]

    return this.c.var.revisions.read<AffiliationRecord>(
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

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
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
            .limit(AffiliationChangeValue.MAX_PERSON_AFFILIATIONS + 1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const rows = result?.results ?? []

    if (rows.length > AffiliationChangeValue.MAX_PERSON_AFFILIATIONS) {
      return new ConflictError("affiliation_limit")
    }

    return rows.map(parse)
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
    const command = {
      id: affiliation.id,
      expected_revision: affiliation.baseRevision,
      person_id: affiliation.personId,
      organization_id: affiliation.organizationId,
      department_id: affiliation.departmentId,
      title: affiliation.title,
      starts_on: affiliation.startsOn,
      ends_on: affiliation.endsOn,
      ending: affiliation.ending,
      status: affiliation.status,
      reason: affiliation.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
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
}
