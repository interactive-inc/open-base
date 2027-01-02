import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, asc, eq, ne, or, sql, type SQL } from "drizzle-orm"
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
  name_kana: z.string().nullable().optional(),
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
  representative_name: z.string().nullable().optional(),
  annual_revenue_yen: z.number().nullable().optional(),
  fiscal_year_end_month: z.number().nullable().optional(),
  reason: z.string().optional(),
  verification: sourceVerificationSchema.optional(),
})

const storage = { table: organizations, target: null, head: heads }

type OrganizationQuery = CatalogQuery &
  Readonly<{
    /** 最新の版がこの外部リンクを持つ組織。 */
    link?: Readonly<{ kind: string; id: string }>
    region?: string
    industry?: string
    min_employee_count?: number
    max_employee_count?: number
    min_annual_revenue_yen?: number
    max_annual_revenue_yen?: number
    /** 決算の月。 */
    fiscal_year_end_month?: number
    /** 除く組織の識別子を `id` の列で選ぶ副問い合わせ。ほかの業務が組織を指しているかで絞るときに、入口が渡す。 */
    excluding?: readonly SQL[]
  }>

export class OrganizationRepository {
  constructor(private readonly c: Context) {}

  /**
   * 組織の版を識別子の順に一覧する。検索語は、名称か読みか別名の一部か、法人番号の全体に一致させる。都道府県か州と業種は、
   * 記録した文字列の全体に一致させる。名称の読みと、相手の仕事と規模のうち、分からない項目は null で返す。
   */
  async list(query: OrganizationQuery) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        // 検索語は、版の本文を読まない `matching` が受け持つ。
        predicate: () => sql`0`,
        scope: and(
          query.link &&
            sql`current.record_id IN ${new QueryBuilder()
              .select({ id: links.organizationId })
              .from(links)
              .where(and(eq(links.kind, query.link.kind), eq(links.externalId, query.link.id)))}`,
          this.matching(query),
          // `+` は、比べる列の型を外して、副問い合わせの側の式の索引で引かせる。外すと、組織ごとに全件を読む。
          ...(query.excluding ?? []).map(
            (ids) =>
              sql`NOT EXISTS (SELECT 1 FROM (${ids}) excluded WHERE excluded.id = +current.record_id)`,
          ),
        ),
      },
      { ...query, search: undefined },
    )

    return rows.map((row) => ({
      ...row,
      name_kana: row.name_kana ?? null,
      website: row.website ?? null,
      region: row.region ?? null,
      industry: row.industry ?? null,
      employee_count: row.employee_count ?? null,
      capital_yen: row.capital_yen ?? null,
      established_year: row.established_year ?? null,
      representative_name: row.representative_name ?? null,
      annual_revenue_yen: row.annual_revenue_yen ?? null,
      fiscal_year_end_month: row.fiscal_year_end_month ?? null,
      verification: row.verification ?? null,
    }))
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

  /**
   * 名称と読みと別名の一部、法人番号、都道府県か州、業種、従業員数と売上高の幅、決算の月に合う版の条件。版の本文を読まず、
   * 索引 `organization_search` を一度だけ通して選ぶ。何も絞らなければ undefined。
   */
  private matching(query: OrganizationQuery): SQL | undefined {
    // 名称だけ空白を無視する。法人番号は入力どおりの完全一致で探す。
    const name = query.search?.replace(/[ 　]/gu, "") || query.search

    const conditions = and(
      query.search === undefined
        ? undefined
        : or(
            sql`instr(lower(replace(replace(${this.at("$.name")}, ' ', ''), '　', '')), lower(${name})) > 0`,
            sql`instr(lower(replace(replace(${this.at("$.name_kana")}, ' ', ''), '　', '')), lower(${name})) > 0`,
            sql`EXISTS (SELECT 1 FROM json_each(${this.at("$.aliases")}) alias WHERE instr(lower(replace(replace(alias.value, ' ', ''), '　', '')), lower(${name})) > 0)`,
            sql`${this.at("$.corporate_number")} = ${query.search}`,
          ),
      query.region === undefined ? undefined : sql`${this.at("$.region")} = ${query.region}`,
      query.industry === undefined ? undefined : sql`${this.at("$.industry")} = ${query.industry}`,
      query.min_employee_count === undefined
        ? undefined
        : sql`${this.at("$.employee_count")} >= ${query.min_employee_count}`,
      query.max_employee_count === undefined
        ? undefined
        : sql`${this.at("$.employee_count")} <= ${query.max_employee_count}`,
      query.min_annual_revenue_yen === undefined
        ? undefined
        : sql`${this.at("$.annual_revenue_yen")} >= ${query.min_annual_revenue_yen}`,
      query.max_annual_revenue_yen === undefined
        ? undefined
        : sql`${this.at("$.annual_revenue_yen")} <= ${query.max_annual_revenue_yen}`,
      query.fiscal_year_end_month === undefined
        ? undefined
        : sql`${this.at("$.fiscal_year_end_month")} = ${query.fiscal_year_end_month}`,
    )

    return (
      conditions &&
      sql`(current.record_id, current.revision) IN (SELECT matched.record_id, matched.revision FROM ${organizations} matched INDEXED BY organization_search WHERE ${conditions})`
    )
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(matched.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(organization: OrganizationEntity): z.infer<typeof rowSchema> {
    return {
      id: organization.id,
      expected_revision: organization.version.expected_revision,
      name: organization.version.name,
      name_kana: organization.version.name_kana,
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
      representative_name: organization.version.representative_name,
      annual_revenue_yen: organization.version.annual_revenue_yen,
      fiscal_year_end_month: organization.version.fiscal_year_end_month,
      reason: organization.version.reason,
      verification: organization.version.verification,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new OrganizationEntity({
      version: new OrganizationChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
