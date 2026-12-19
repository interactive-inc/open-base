import type { ReferencePeriod } from "@/contexts/company/revision/domain/definitions/reference-period.definition"
import {
  type CompanyJsonObject,
  ResourceRevisionValue,
} from "@/contexts/company/revision/domain/values/resource-revision.value"
import type { CompanyResourceType } from "@/contexts/company/revision/domain/catalogs/company-resource-type.catalog"
import type { CalendarDate } from "@/contexts/company/kernel/domain/definitions/calendar-date.definition"
import { CompanySnapshotRevisionError } from "@/contexts/company/kernel/domain/errors"
import type {
  CompanyResourceQuery,
  CompanyResourceReadResult,
} from "@/contexts/company/revision/interface/ports/company-resources"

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

type CompanyResourceCandidateFilter = Readonly<{ condition: string; binds: ReadonlyArray<string> }>

function placeholders(values: ReadonlyArray<unknown>): string {
  return values.map(() => "?").join(", ")
}

/**
 * 属性で絞る照会は、版を選ぶ前にその値を一度でも持った resource へ候補を狭める。
 * 版の選択は resource ごとに閉じるので、選ばれた版が条件を満たす resource は必ず候補に残り、結果は変わらない。
 * 種別と JSON path を文字列のまま書くのは、部分式索引（company_resource_revisions_*_lookup_idx）に一致させるため。
 */
function toCandidateFilters(
  query: CompanyResourceQuery,
): ReadonlyArray<CompanyResourceCandidateFilter> {
  const lookups = [
    { type: "account-employee-link", path: "$.accountId", values: query.accountLinkAccountIds },
    { type: "account-employee-link", path: "$.employeeId", values: query.accountLinkEmployeeIds },
    { type: "employment", path: "$.employeeId", values: query.employmentEmployeeIds },
  ]
  const filters: CompanyResourceCandidateFilter[] = []
  for (const lookup of lookups) {
    if (lookup.values === undefined) continue
    filters.push({
      condition: `AND resource.resource_id IN (
        SELECT candidate.resource_id FROM company_resource_revisions AS candidate
         WHERE candidate.organization_id = ?
           AND candidate.resource_type = '${lookup.type}'
           AND json_extract(candidate.attributes_json, '${lookup.path}') IN (SELECT value FROM json_each(?))
      )`,
      binds: [query.organizationId, JSON.stringify(lookup.values)],
    })
  }
  return filters
}

function toCompanyResource(row: CompanyResourceRow): ResourceRevisionValue | Error {
  if (!ResourceRevisionValue.isType(row.resource_type)) {
    return new Error("Unknown Company resource type")
  }
  if (row.state !== "active" && row.state !== "void") return new Error("Invalid Company state")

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
    attributes: attributes as CompanyJsonObject,
  })
}
export class CompanyRevisionReaderAdapter {
  constructor(private readonly c: Readonly<{ database: D1Database }>) {}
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
      const binds: unknown[] = []
      // ID と種別の上限をそれぞれ許容し、時点・会社の条件を足しても D1 の bind 上限を超えない。
      const conditions = ["resource_type IN (SELECT value FROM json_each(?))"]
      binds.push(JSON.stringify(query.types))
      if (query.ids !== undefined && query.ids.length > 0) {
        conditions.push("resource_id IN (SELECT value FROM json_each(?))")
        binds.push(JSON.stringify(query.ids))
      }

      // code は版を選んだ後で絞る。先に絞ると改名済みの旧版が復活する。
      const codeCondition =
        query.codes === undefined
          ? ""
          : "AND json_extract(attributes_json, '$.code') IN (SELECT value FROM json_each(?))"
      const codeBinds = query.codes === undefined ? [] : [JSON.stringify(query.codes)]
      const resourceEmployeeIds = query.employmentEmployeeIds ?? query.accountLinkEmployeeIds
      const resourceEmployeeCondition =
        resourceEmployeeIds === undefined
          ? ""
          : "AND json_extract(attributes_json, '$.employeeId') IN (SELECT value FROM json_each(?))"
      const resourceEmployeeBinds =
        resourceEmployeeIds === undefined ? [] : [JSON.stringify(resourceEmployeeIds)]
      const accountCondition =
        query.accountLinkAccountIds === undefined
          ? ""
          : "AND json_extract(attributes_json, '$.accountId') IN (SELECT value FROM json_each(?))"
      const accountBinds =
        query.accountLinkAccountIds === undefined
          ? []
          : [JSON.stringify(query.accountLinkAccountIds)]
      const effectiveEndCondition =
        query.includeEnded === true ? "" : "AND (effective_to IS NULL OR effective_to > ?)"
      const candidateFilters = toCandidateFilters(query)
      const candidateCondition = candidateFilters.map((filter) => filter.condition).join("\n")
      const candidateBinds = candidateFilters.flatMap((filter) => filter.binds)
      // 候補で絞るときは、単項 + で会社版の範囲条件を索引に使わせない。統計の無いDBでは、会社版の範囲で
      // 組織の全版を読む索引が、候補の resource を一意索引で引く計画より先に選ばれるため。
      const revisionColumn =
        candidateFilters.length === 0
          ? "resource.organization_revision"
          : "+resource.organization_revision"

      const resourceStatement =
        query.organizationRevision !== undefined
          ? this.c.database
              .prepare(
                `WITH date_ranked AS (
                 SELECT resource.*,
                        row_number() OVER (
                          PARTITION BY resource.resource_type, resource.resource_id,
                            CASE WHEN ? IS NULL OR resource.resource_type = 'organization-unit'
                              THEN NULL ELSE resource.effective_from END
                          ORDER BY resource.revision DESC
                        ) AS date_rank
                   FROM company_resource_revisions resource
                  WHERE resource.organization_id = ?
                    AND ${revisionColumn} <= ?
                    AND (? IS NULL OR resource.resource_type = 'organization-unit' OR resource.effective_from <= ?)
                    AND ${conditions.map((condition) => `resource.${condition}`).join(" AND ")}
                    ${candidateCondition}
               ), ranked_resources AS (
                 SELECT date_ranked.*,
                        row_number() OVER (
                          PARTITION BY resource_type, resource_id
                          ORDER BY CASE WHEN ? IS NULL OR resource_type = 'organization-unit'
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
                         AND correction.organization_revision <= ?
                    )
               )
               SELECT organization_id, resource_type, resource_id, revision, state,
                      effective_from, effective_to, attributes_json
                 FROM ranked_resources
                WHERE effective_rank = 1 AND state = 'active'
                  AND (? IS NULL OR (effective_from <= ? ${effectiveEndCondition}))
                ${codeCondition}
                ${resourceEmployeeCondition}
                ${accountCondition}
                  ORDER BY resource_type, resource_id`,
              )
              .bind(
                query.effectiveOn ?? null,
                query.organizationId,
                query.organizationRevision,
                query.effectiveOn ?? null,
                query.effectiveOn ?? null,
                ...binds,
                ...candidateBinds,
                query.effectiveOn ?? null,
                query.organizationRevision,
                query.effectiveOn ?? null,
                query.effectiveOn ?? null,
                ...(query.includeEnded === true ? [] : [query.effectiveOn ?? null]),
                ...codeBinds,
                ...resourceEmployeeBinds,
                ...accountBinds,
              )
          : query.effectiveOn === undefined
            ? this.c.database
                .prepare(
                  `SELECT organization_id, resource_type, resource_id, revision, state,
                        effective_from, effective_to, attributes_json
                   FROM company_resource_heads
                  WHERE organization_id = ?
                    AND state = 'active'
                    AND ${conditions.join(" AND ")}
                  ${codeCondition}
                  ${resourceEmployeeCondition}
                  ${accountCondition}
                  ORDER BY resource_type, resource_id`,
                )
                .bind(
                  query.organizationId,
                  ...binds,
                  ...codeBinds,
                  ...resourceEmployeeBinds,
                  ...accountBinds,
                )
            : this.c.database
                .prepare(
                  `WITH snapshot AS (
                   SELECT revision
                     FROM company_organizations
                    WHERE id = ?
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
                    WHERE resource.organization_id = ?
                      AND ${revisionColumn} <= snapshot.revision
                      AND (resource.resource_type = 'organization-unit' OR resource.effective_from <= ?)
                      AND ${conditions.map((condition) => `resource.${condition}`).join(" AND ")}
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
                    AND effective_from <= ?
                    ${effectiveEndCondition}
                  ${codeCondition}
                  ${resourceEmployeeCondition}
                  ${accountCondition}
                  ORDER BY resource_type, resource_id`,
                )
                .bind(
                  query.organizationId,
                  query.organizationId,
                  query.effectiveOn,
                  ...binds,
                  ...candidateBinds,
                  query.effectiveOn,
                  ...(query.includeEnded === true ? [] : [query.effectiveOn]),
                  ...codeBinds,
                  ...resourceEmployeeBinds,
                  ...accountBinds,
                )

      const [revisionResult, resourceResult] = await this.c.database.batch([
        this.c.database
          .prepare("SELECT revision FROM company_organizations WHERE id = ?")
          .bind(query.organizationId),
        resourceStatement,
      ])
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
        const resource = toCompanyResource(row as CompanyResourceRow)
        if (resource instanceof Error) return { ok: false, cause: resource }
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
    if (!ids.length) return []
    const result = await this.c.database
      .prepare(`SELECT organization_id AS organizationId, resource_type AS type, resource_id AS id, revision, state,
     effective_from AS effectiveFrom,effective_to AS effectiveTo FROM (
       SELECT organization_id,resource_type,resource_id,revision,state,effective_from,effective_to,
       row_number() OVER (PARTITION BY resource_type,resource_id,effective_from ORDER BY revision DESC) AS rank
       FROM company_resource_revisions
       WHERE organization_id=?1 AND organization_revision<=?2 AND resource_id IN (SELECT value FROM json_each(?3))
     ) WHERE rank=1`)
      .bind(organizationId, revision, JSON.stringify(ids))
      .all<ReferencePeriod>()
    if (!result.success) throw new Error("Company reference history unavailable")
    return result.results
  }

  async findReportingRelationHistory(
    organizationId: string,
    revision: number,
  ): Promise<ReadonlyArray<ResourceRevisionValue> | Error> {
    return this.findResourceHistory(organizationId, ["reporting-relation"], revision)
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
    types: ReadonlyArray<CompanyResourceType>,
    revision: number,
  ): Promise<ReadonlyArray<ResourceRevisionValue> | Error> {
    const history = await this.c.database
      .prepare(`SELECT organization_id, resource_type, resource_id, revision, state,
                      effective_from, effective_to, attributes_json
                 FROM company_resource_revisions
                WHERE organization_id = ? AND resource_type IN (${placeholders(types)})
                  AND organization_revision <= ?
                ORDER BY resource_type, resource_id, revision`)
      .bind(organizationId, ...types, revision)
      .all<CompanyResourceRow>()
    if (!history.success) return new Error("Company resource history is unavailable")
    const resources: ResourceRevisionValue[] = []
    for (const row of history.results) {
      const resource = toCompanyResource(row)
      if (resource instanceof Error) return resource
      resources.push(resource)
    }
    return resources
  }
}
