import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, asc, eq, ne, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  organizationHeads as heads,
  organizationLinks as links,
  organizationRevisions as organizations,
} from "@open-base/core/database/schema/external/organization"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import type { OrganizationRegistrationEntity } from "@open-base/core/external/organization/domain/entities/organization-registration.entity"
import { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した版のJSONの形。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  aliases: z.array(z.string()),
  corporate_number: z.string().nullable(),
  status: z.enum(["active", "inactive"]),
  links: z.array(z.strictObject({ kind: z.string(), id: z.string() })).optional(),
  website: z.string().nullable().optional(),
  region: z.string().nullable().optional(),
  industry: z.string().nullable().optional(),
  employee_count: z.number().nullable().optional(),
  capital_yen: z.number().nullable().optional(),
  established_year: z.number().nullable().optional(),
  reason: z.string().optional(),
})

const storage = { table: organizations, target: null, head: heads }

export class OrganizationRepository {
  constructor(private readonly c: Context) {}

  /**
   * 検索語は名称、別名、法人番号に一致させる。識別子を並べると、そのどれかの組織だけを、外部リンクを渡すと、最新の版が
   * その外部リンクを持つ組織だけを返す。
   */
  list(
    query: CatalogQuery &
      Readonly<{ ids?: readonly string[]; link?: Readonly<{ kind: string; id: string }> }>,
  ) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        scope: and(
          query.ids &&
            sql`current.record_id IN (SELECT value FROM json_each(${JSON.stringify(query.ids)}))`,
          query.link &&
            sql`current.record_id IN ${new QueryBuilder()
              .select({ id: links.organizationId })
              .from(links)
              .where(and(eq(links.kind, query.link.kind), eq(links.externalId, query.link.id)))}`,
        ),
        predicate: (search) =>
          sql`(EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.aliases') alias WHERE instr(lower(alias.value), lower(${search})) > 0) OR json_extract(current.snapshot_json, '$.corporate_number') = ${search})`,
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(organizations, {
      id,
      key,
      compare: "latest",
      head: heads,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 渡した外部リンクのどれかを最新の版に持つ組織の最新の版。一つの外部リンクは一つの組織にだけ属する。 */
  async findByLinks(wanted: ReadonlyArray<Readonly<{ kind: string; id: string }>>) {
    if (wanted.length === 0) {
      return []
    }

    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .selectDistinct({ snapshot_json: organizations.snapshotJson })
        .from(links)
        .innerJoin(
          organizations,
          and(
            eq(organizations.recordId, links.organizationId),
            eq(organizations.revision, links.revision),
          ),
        )
        .where(
          sql`(${links.kind}, ${links.externalId}) IN (SELECT json_extract(wanted.value, '$.kind'), json_extract(wanted.value, '$.id') FROM json_each(${JSON.stringify(wanted)}) wanted)`,
        )
        .orderBy(asc(organizations.recordId)),
    )

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => this.restore(row))
  }

  /**
   * 組織が記録されているか。保存の前に失敗の理由を返すための読み取りで、保存の時に残っていることは、部署、メモ、組織
   * どうしの関係のtriggerが確かめる。
   */
  async exists(id: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(organizations)
        .where(eq(organizations.recordId, id))
        .limit(1),
    )

    const result = (
      await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  /** 別の組織の最新の版が同じ法人番号を持つか。 */
  async isCorporateNumberTaken(id: string, corporateNumber: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(organizations)
        .where(
          and(
            ne(organizations.recordId, id),
            sql`json_extract(${organizations.snapshotJson}, '$.corporate_number') = ${corporateNumber}`,
            isLatestCatalogRevision(storage, organizations),
          ),
        )
        .limit(1),
    )

    const result = (
      await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  /** 版を一つ足す。登録で足す版は、足した版を指す受付を同じバッチで記録する。 */
  save(organization: OrganizationEntity, key: string, receipt?: OrganizationRegistrationEntity) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(organization),
      key,
      after: receipt ? [new OrganizationRegistrationRepository(this.c).prepareSave(receipt)] : [],
    })
  }

  /**
   * 組織を全ての版ごと消す。部署、メモ、組織どうしの関係が指す組織は trigger が拒否する。消した版の外部リンクの写しと
   * 登録の受付は trigger が一緒に消す。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  private toRow(organization: OrganizationEntity): z.infer<typeof rowSchema> {
    return {
      id: organization.id,
      expected_revision: organization.version.expected_revision,
      name: organization.version.name,
      aliases: organization.version.aliases,
      corporate_number: organization.version.corporate_number,
      status: organization.version.status,
      links: organization.version.links,
      website: organization.version.website,
      region: organization.version.region,
      industry: organization.version.industry,
      employee_count: organization.version.employee_count,
      capital_yen: organization.version.capital_yen,
      established_year: organization.version.established_year,
      reason: organization.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new OrganizationEntity({
      version: new OrganizationChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
