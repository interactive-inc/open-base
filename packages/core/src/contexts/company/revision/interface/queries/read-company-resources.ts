import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  companyOrganizations,
  companyResourceRevisions,
} from "@open-base/core/database/schema/company/revision"
import { sql, type SQL } from "drizzle-orm"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { ReferencePeriod } from "@open-base/core/company/revision/domain/values/reference-period.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanySnapshotRevisionError } from "@open-base/core/company/kernel/domain/errors"

type CompanyResourceQuery = Readonly<{
  organizationId: string
  types: ReadonlyArray<ResourceRevisionValue["type"]>
  ids?: ReadonlyArray<string>
  codes?: ReadonlyArray<string>
  /** 雇用の版を確定した後、その版の従業員で絞る。 */
  employmentEmployeeIds?: ReadonlyArray<string>
  /** Account 対応の版を確定した後、その版の従業員で絞る。 */
  accountLinkEmployeeIds?: ReadonlyArray<string>
  /** Account 対応の版を確定した後、その版の Account で絞る。 */
  accountLinkAccountIds?: ReadonlyArray<string>
  effectiveOn?: CalendarDate
  /** 時点までに開始した終了済み資源も、履歴上の参照先として返す。 */
  includeEnded?: boolean
  organizationRevision?: number
}>

type CompanyResourceReadResult =
  | Readonly<{
      ok: true
      organizationRevision: number
      resources: ReadonlyArray<ResourceRevisionValue>
    }>
  | Readonly<{ ok: false; cause: unknown }>

type CompanyResourceRow = Readonly<{
  organization_id: string
  resource_type: string
  resource_id: string
  revision: number
  state: string
  effective_from: string
  effective_to: string | null
  attributes_json: string
}>
export class ReadCompanyResources {
  constructor(private readonly c: Context) {}
  async findMany(query: CompanyResourceQuery): Promise<CompanyResourceReadResult> {
    if (
      query.types.length < 1 ||
      query.types.length > 100 ||
      (query.ids?.length ?? 0) > 100 ||
      (query.codes?.length ?? 0) > 100 ||
      (query.employmentEmployeeIds?.length ?? 0) > 100 ||
      (query.accountLinkEmployeeIds?.length ?? 0) > 100 ||
      (query.accountLinkAccountIds?.length ?? 0) > 100 ||
      (query.employmentEmployeeIds !== undefined &&
        (query.types.length !== 1 || query.types[0] !== "employment")) ||
      (query.accountLinkEmployeeIds !== undefined &&
        (query.types.length !== 1 || query.types[0] !== "account-employee-link")) ||
      (query.accountLinkAccountIds !== undefined &&
        (query.types.length !== 1 || query.types[0] !== "account-employee-link"))
    ) {
      return { ok: false, cause: new Error("Invalid Company resource query") }
    }

    if (
      query.organizationRevision !== undefined &&
      (!Number.isSafeInteger(query.organizationRevision) || query.organizationRevision < 0)
    ) {
      return { ok: false, cause: new CompanySnapshotRevisionError() }
    }

    if (query.includeEnded === true && query.effectiveOn === undefined) {
      return { ok: false, cause: new Error("includeEnded requires effectiveOn") }
    }

    try {
      const effectiveOn = query.effectiveOn ?? null

      // ID と種別の上限をそれぞれ許容し、時点・会社の条件を足しても D1 の bind 上限を超えない。
      const conditions = (alias: SQL) => [
        sql`${alias}resource_type IN (SELECT value FROM json_each(${JSON.stringify(query.types)}))`,
        ...(query.ids !== undefined && query.ids.length > 0
          ? [
              sql`${alias}resource_id IN (SELECT value FROM json_each(${JSON.stringify(query.ids)}))`,
            ]
          : []),
      ]

      const resourceConditions = sql.join(conditions(sql`resource.`), sql` AND `)

      // code は版を選んだ後で絞る。先に絞ると改名済みの旧版が復活する。
      const codeCondition =
        query.codes === undefined
          ? sql``
          : sql`AND json_extract(attributes_json, '$.code') IN (SELECT value FROM json_each(${JSON.stringify(query.codes)}))`

      const resourceEmployeeIds = query.employmentEmployeeIds ?? query.accountLinkEmployeeIds

      const resourceEmployeeCondition =
        resourceEmployeeIds === undefined
          ? sql``
          : sql`AND json_extract(attributes_json, '$.employeeId') IN (SELECT value FROM json_each(${JSON.stringify(resourceEmployeeIds)}))`

      const accountCondition =
        query.accountLinkAccountIds === undefined
          ? sql``
          : sql`AND json_extract(attributes_json, '$.accountId') IN (SELECT value FROM json_each(${JSON.stringify(query.accountLinkAccountIds)}))`

      const effectiveEndCondition =
        query.includeEnded === true
          ? sql``
          : sql`AND (effective_to IS NULL OR effective_to > ${effectiveOn})`

      const candidateFilters = ReadCompanyResources.toCandidateFilters(query)
      const candidateCondition = sql.join([...candidateFilters], sql`\n`)

      // 候補で絞るときは、単項 + で会社版の範囲条件を索引に使わせない。統計の無いDBでは、会社版の範囲で
      // 組織の全版を読む索引が、候補の resource を一意索引で引く計画より先に選ばれるため。
      const revisionColumn =
        candidateFilters.length === 0
          ? sql`resource.organization_revision`
          : sql`+resource.organization_revision`

      const resourceStatement =
        query.organizationRevision !== undefined
          ? toD1Statement(
              this.c.env.DB,
              sql`WITH date_ranked AS (
                 SELECT resource.*,
                        row_number() OVER (
                          PARTITION BY resource.resource_type, resource.resource_id,
                            CASE WHEN ${effectiveOn} IS NULL OR resource.resource_type = 'organization-unit'
                              THEN NULL ELSE resource.effective_from END
                          ORDER BY resource.revision DESC
                        ) AS date_rank
                   FROM company_resource_revisions resource
                  WHERE resource.organization_id = ${query.organizationId}
                    AND ${revisionColumn} <= ${query.organizationRevision}
                    AND (${effectiveOn} IS NULL OR resource.resource_type = 'organization-unit' OR resource.effective_from <= ${effectiveOn})
                    AND ${resourceConditions}
                    ${candidateCondition}
               ), ranked_resources AS (
                 SELECT date_ranked.*,
                        row_number() OVER (
                          PARTITION BY resource_type, resource_id
                          ORDER BY CASE WHEN ${effectiveOn} IS NULL OR resource_type = 'organization-unit'
                            THEN NULL ELSE effective_from END DESC, revision DESC
                        ) AS effective_rank
                   FROM date_ranked
                  WHERE date_rank = 1 AND NOT (state = 'void' AND corrects_revision IS NOT NULL)
                    AND NOT EXISTS (
                      SELECT 1 FROM company_resource_revisions correction
                       WHERE correction.organization_id = date_ranked.organization_id
                         AND correction.resource_type = date_ranked.resource_type
                         AND correction.resource_id = date_ranked.resource_id
                         AND correction.corrects_revision = date_ranked.revision
                         AND correction.organization_revision <= ${query.organizationRevision}
                    )
               )
               SELECT organization_id, resource_type, resource_id, revision, state,
                      effective_from, effective_to, attributes_json
                 FROM ranked_resources
                WHERE effective_rank = 1 AND state = 'active'
                  AND (${effectiveOn} IS NULL OR (effective_from <= ${effectiveOn} ${effectiveEndCondition}))
                ${codeCondition}
                ${resourceEmployeeCondition}
                ${accountCondition}
                  ORDER BY resource_type, resource_id`,
            )
          : query.effectiveOn === undefined
            ? toD1Statement(
                this.c.env.DB,
                sql`SELECT organization_id, resource_type, resource_id, revision, state,
                        effective_from, effective_to, attributes_json
                   FROM company_resource_heads
                  WHERE organization_id = ${query.organizationId}
                    AND state = 'active'
                    AND ${sql.join(conditions(sql``), sql` AND `)}
                  ${codeCondition}
                  ${resourceEmployeeCondition}
                  ${accountCondition}
                  ORDER BY resource_type, resource_id`,
              )
            : toD1Statement(
                this.c.env.DB,
                sql`WITH snapshot AS (
                   SELECT revision
                     FROM company_organizations
                    WHERE id = ${query.organizationId}
                 ),
                 date_ranked AS (
                   SELECT resource.organization_id,
                          resource.resource_type,
                          resource.resource_id,
                          resource.revision,
                          resource.state,
                          resource.effective_from,
                          resource.effective_to,
                          resource.attributes_json,
                          resource.corrects_revision,
                          row_number() OVER (
                            PARTITION BY resource.resource_type, resource.resource_id,
                              CASE WHEN resource.resource_type = 'organization-unit' THEN NULL ELSE resource.effective_from END
                            ORDER BY resource.revision DESC
                          ) AS date_rank
                     FROM company_resource_revisions AS resource
                     CROSS JOIN snapshot
                    WHERE resource.organization_id = ${query.organizationId}
                      AND ${revisionColumn} <= snapshot.revision
                      AND (resource.resource_type = 'organization-unit' OR resource.effective_from <= ${query.effectiveOn})
                      AND ${resourceConditions}
                    ${candidateCondition}
                 ), ranked_resources AS (
                   SELECT date_ranked.*,
                          row_number() OVER (
                            PARTITION BY resource_type, resource_id
                            ORDER BY CASE WHEN resource_type = 'organization-unit' THEN NULL ELSE effective_from END DESC, revision DESC
                          ) AS effective_rank
                     FROM date_ranked
                    WHERE date_rank = 1 AND NOT (state = 'void' AND corrects_revision IS NOT NULL)
                      AND NOT EXISTS (
                        SELECT 1 FROM company_resource_revisions correction
                         WHERE correction.organization_id = date_ranked.organization_id
                           AND correction.resource_type = date_ranked.resource_type
                           AND correction.resource_id = date_ranked.resource_id
                           AND correction.corrects_revision = date_ranked.revision
                           AND correction.organization_revision <= (SELECT revision FROM snapshot)
                      )
                 )
                 SELECT organization_id, resource_type, resource_id, revision, state,
                        effective_from, effective_to, attributes_json
                   FROM ranked_resources
                  WHERE effective_rank = 1
                    AND state = 'active'
                    AND effective_from <= ${query.effectiveOn}
                    ${effectiveEndCondition}
                  ${codeCondition}
                  ${resourceEmployeeCondition}
                  ${accountCondition}
                  ORDER BY resource_type, resource_id`,
              )

      const batch2 = await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision FROM ${companyOrganizations} WHERE id = ${query.organizationId}`,
        ),
        resourceStatement,
      ])

      const revisionResult = batch2[0]
      const resourceResult = batch2[1]
      const revisionRow = revisionResult?.results[0]

      const revision =
        revisionRow !== undefined &&
        revisionRow !== null &&
        typeof revisionRow === "object" &&
        "revision" in revisionRow
          ? revisionRow.revision
          : undefined

      if (
        revision !== undefined &&
        (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0)
      ) {
        return { ok: false, cause: new Error("Invalid Company organization revision") }
      }

      if (
        query.organizationRevision !== undefined &&
        (typeof revision !== "number" || query.organizationRevision > revision)
      ) {
        return { ok: false, cause: new CompanySnapshotRevisionError() }
      }

      const resources: ResourceRevisionValue[] = []

      for (const row of resourceResult?.results ?? []) {
        const resource = ReadCompanyResources.toCompanyResource(row as CompanyResourceRow)

        if (resource instanceof Error) {
          return { ok: false, cause: resource }
        }

        resources.push(resource)
      }

      return {
        ok: true,
        organizationRevision: query.organizationRevision ?? (revision === undefined ? 0 : revision),
        resources,
      }
    } catch (cause) {
      return { ok: false, cause }
    }
  }

  /** 基準版で存在した発効日ごとの最終版だけを読む。過去の個人情報は取り出さない。 */
  async findReferencePeriods(
    organizationId: string,
    revision: number,
    ids: readonly string[],
  ): Promise<readonly ReferencePeriod[]> {
    if (!ids.length) {
      return []
    }

    const result = await toD1Statement(
      this.c.env.DB,
      sql`SELECT organization_id AS organizationId, resource_type AS type, resource_id AS id, revision, state,
     effective_from AS effectiveFrom,effective_to AS effectiveTo FROM (
       SELECT organization_id,resource_type,resource_id,revision,state,effective_from,effective_to,
       row_number() OVER (PARTITION BY resource_type,resource_id,effective_from ORDER BY revision DESC) AS rank
       FROM ${companyResourceRevisions}
       WHERE organization_id=${organizationId} AND organization_revision<=${revision} AND resource_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
     ) WHERE rank=1`,
    ).all<ReferencePeriod>()

    if (!result.success) {
      throw new Error("Company reference history unavailable")
    }

    return result.results
  }

  /** 基準版までに保存された訂正。履歴から有効な期間を組み立てるときに、版の並びと一緒に渡す。 */
  async findCorrections(
    organizationId: string,
    revision: number,
  ): Promise<ReadonlyArray<CompanyResourceCorrection> | Error> {
    const corrections = await toD1Statement(
      this.c.env.DB,
      sql`SELECT resource_type AS type, resource_id AS id, revision, corrects_revision AS correctsRevision
            FROM ${companyResourceRevisions}
           WHERE organization_id = ${organizationId} AND corrects_revision IS NOT NULL
             AND organization_revision <= ${revision}`,
    ).all<CompanyResourceCorrection>()

    if (!corrections.success) {
      return new Error("Company corrections are unavailable")
    }

    return corrections.results
  }

  async findReportingRelationHistory(
    organizationId: string,
    revision: number,
  ): Promise<ReadonlyArray<ResourceRevisionValue> | Error> {
    return this.findResourceHistory(organizationId, ["reporting-relation"], revision)
  }

  /** 任期を持つ記録の全ての版。 */
  async findTenureHistory(
    organizationId: string,
    revision: number,
  ): Promise<ReadonlyArray<ResourceRevisionValue> | Error> {
    return this.findResourceHistory(
      organizationId,
      [
        "assignment",
        "office-assignment",
        "responsibility-assignment",
        "collective-body-membership",
      ],
      revision,
    )
  }

  async findEmploymentDependentHistory(
    organizationId: string,
    revision: number,
  ): Promise<ReadonlyArray<ResourceRevisionValue> | Error> {
    return this.findResourceHistory(
      organizationId,
      [
        "office-assignment",
        "grade-assignment",
        "organizational-authority",
        "responsibility-assignment",
        "collective-body-membership",
      ],
      revision,
    )
  }

  private async findResourceHistory(
    organizationId: string,
    types: ReadonlyArray<ResourceRevisionValue["type"]>,
    revision: number,
  ): Promise<ReadonlyArray<ResourceRevisionValue> | Error> {
    const history = await toD1Statement(
      this.c.env.DB,
      sql`SELECT organization_id, resource_type, resource_id, revision, state,
                      effective_from, effective_to, attributes_json
                 FROM ${companyResourceRevisions}
                WHERE organization_id = ${organizationId} AND resource_type IN (${sql.join(
                  types.map((type) => sql`${type}`),
                  sql`, `,
                )})
                  AND organization_revision <= ${revision}
                ORDER BY resource_type, resource_id, revision`,
    ).all<CompanyResourceRow>()

    if (!history.success) {
      return new Error("Company resource history is unavailable")
    }

    const resources: ResourceRevisionValue[] = []

    for (const row of history.results) {
      const resource = ReadCompanyResources.toCompanyResource(row)

      if (resource instanceof Error) {
        return resource
      }

      resources.push(resource)
    }

    return resources
  }

  /**
   * 属性で絞る照会は、版を選ぶ前にその値を一度でも持った resource へ候補を狭める。
   * 版の選択は resource ごとに閉じるので、選ばれた版が条件を満たす resource は必ず候補に残り、結果は変わらない。
   * 種別と JSON path を文字列のまま書くのは、部分式索引（company_resource_revisions_*_lookup_idx）に一致させるため。
   */
  private static toCandidateFilters(query: CompanyResourceQuery): ReadonlyArray<SQL> {
    const lookups = [
      { type: "account-employee-link", path: "$.accountId", values: query.accountLinkAccountIds },
      { type: "account-employee-link", path: "$.employeeId", values: query.accountLinkEmployeeIds },
      { type: "employment", path: "$.employeeId", values: query.employmentEmployeeIds },
    ] as const

    const filters: SQL[] = []

    for (const lookup of lookups) {
      if (lookup.values === undefined) {
        continue
      }

      // 種別と path は上の固定の一覧だけから埋め込む。束縛すると部分式索引に一致しない。
      const type = sql.raw(`'${lookup.type}'`)
      const path = sql.raw(`'${lookup.path}'`)

      filters.push(sql`AND resource.resource_id IN (
        SELECT candidate.resource_id FROM company_resource_revisions AS candidate
         WHERE candidate.organization_id = ${query.organizationId}
           AND candidate.resource_type = ${type}
           AND json_extract(candidate.attributes_json, ${path}) IN (SELECT value FROM json_each(${JSON.stringify(lookup.values)}))
      )`)
    }

    return filters
  }

  private static toCompanyResource(row: CompanyResourceRow): ResourceRevisionValue | Error {
    if (!ResourceRevisionValue.isType(row.resource_type)) {
      return new Error("Unknown Company resource type")
    }

    if (row.state !== "active" && row.state !== "void") {
      return new Error("Invalid Company state")
    }

    let attributes: unknown

    try {
      attributes = JSON.parse(row.attributes_json)
    } catch (cause) {
      return new Error("Invalid Company attributes", { cause })
    }

    if (attributes === null || typeof attributes !== "object" || Array.isArray(attributes)) {
      return new Error("Invalid Company attributes")
    }

    return ResourceRevisionValue.create({
      organizationId: row.organization_id,
      type: row.resource_type,
      id: row.resource_id,
      revision: row.revision,
      state: row.state,
      effectiveFrom: row.effective_from as CalendarDate,
      effectiveTo: row.effective_to as CalendarDate | null,
      attributes: { ...attributes },
    })
  }
}
