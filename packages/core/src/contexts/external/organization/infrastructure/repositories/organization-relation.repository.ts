import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, or, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { organizationRelationRevisions as relations } from "@open-base/core/database/schema/external/organization"
import { OrganizationRelationChangeValue } from "@open-base/core/external/organization/domain/values/organization-relation-change.value"
import { OrganizationRelationEntity } from "@open-base/core/external/organization/domain/entities/organization-relation.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  from_organization_id: z.string(),
  to_organization_id: z.string(),
  kind: z.enum(["member_of", "parent_of", "branch_of"]),
  starts_on: z.string().nullable(),
  ends_on: z.string().nullable(),
  note: z.string().nullable(),
})

const storage = { table: relations, target: null }

/** 一覧の文が版の表に付ける別名。 */
const current = alias(relations, "current")

type OrganizationRelationQuery = Omit<CatalogQuery, "search"> &
  Readonly<{
    /** 関係のどちらかの側の組織。 */
    organization_id?: string
    kind?: z.infer<typeof rowSchema>["kind"]
    /** この日に続いている関係だけを返す。始まりの日が分からない関係は、終わりの日まで続いているとみなす。 */
    on?: string
  }>

export class OrganizationRelationRepository {
  constructor(private readonly c: Context) {}

  /** 関係の版を識別子の順に一覧する。組織は、どちらの側にあっても当てる。 */
  list(query: OrganizationRelationQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: and(
          query.organization_id === undefined
            ? undefined
            : or(
                sql`${this.at("$.from_organization_id")} = ${query.organization_id}`,
                sql`${this.at("$.to_organization_id")} = ${query.organization_id}`,
              ),
          query.kind === undefined ? undefined : sql`${this.at("$.kind")} = ${query.kind}`,
          query.on === undefined ? undefined : this.within(query.on),
        ),
      },
      { ...query, search: undefined },
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(relations, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 同じ組と種類の別の関係と、期間が重なるか。分からない始まりの日は、どの日より前とみなす。 */
  isOverlapping(relation: OrganizationRelationChangeValue) {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${relations} current
        WHERE ${this.at("$.from_organization_id")} = ${relation.from_organization_id}
          AND ${this.at("$.to_organization_id")} = ${relation.to_organization_id}
          AND ${this.at("$.kind")} = ${relation.kind}
          AND current.record_id != ${relation.id}
          AND ${isLatestCatalogRevision(storage, current)}
          AND (${this.at("$.ends_on")} IS NULL OR ${relation.starts_on} IS NULL OR ${relation.starts_on} < ${this.at("$.ends_on")})
          AND (${relation.ends_on} IS NULL OR ${this.at("$.starts_on")} IS NULL OR ${this.at("$.starts_on")} < ${relation.ends_on}))`,
    )
  }

  save(relation: OrganizationRelationEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(relation), key })
  }

  /** 関係を全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  /** その日に続いているか。終わりの日は期間に含まない。 */
  private within(on: string): SQL {
    return sql`(${this.at("$.starts_on")} IS NULL OR ${this.at("$.starts_on")} <= ${on})
      AND (${this.at("$.ends_on")} IS NULL OR ${this.at("$.ends_on")} > ${on})`
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(relation: OrganizationRelationEntity): z.infer<typeof rowSchema> {
    return {
      id: relation.id,
      expected_revision: relation.version.expected_revision,
      from_organization_id: relation.version.from_organization_id,
      to_organization_id: relation.version.to_organization_id,
      kind: relation.version.kind,
      starts_on: relation.version.starts_on,
      ends_on: relation.version.ends_on,
      note: relation.version.note,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new OrganizationRelationEntity({
      version: new OrganizationRelationChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
