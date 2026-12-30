import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys, splitPage } from "@open-base/core/lib/utils"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  companyOrganizations,
  companyResourceRevisions,
} from "@open-base/core/database/schema/company/revision"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyChangeRecordEntity } from "@open-base/core/company/revision/domain/entities/company-change-record.entity"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanySnapshotRevisionError } from "@open-base/core/company/kernel/domain/errors"

type Query = Readonly<{
  organizationId: string
  type: ResourceRevisionValue["type"]
  id: string
  afterRevision: number
  throughRevision: number | null
  limit: number
}>

/** 台帳の版の行。根拠はJSONの文字列で持つ。 */
const rowSchema = z.object({
  organization_revision: z.number(),
  resource_type: z.enum(ResourceRevisionValue.types),
  resource_id: z.string(),
  revision: z.number(),
  command_id: z.string(),
  actor_account_id: z.string(),
  reason: z.string(),
  evidence_references_json: z.string(),
  corrects_revision: z.number().nullable(),
  state: z.enum(["active", "void"]),
  effective_from: z.string(),
  effective_to: z.string().nullable(),
  recorded_at: z.number(),
  attributes_json: z.string(),
})

/** 一資源の全revisionを、指定した会社版を超えない位置で順に取得する。 */
export class CompanyResourceHistoryRepository {
  constructor(private readonly c: Context) {}

  async list(query: Query) {
    try {
      const pages = await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision FROM ${companyOrganizations} WHERE id = ${query.organizationId}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT organization_revision, resource_type, resource_id, revision,
            command_id, actor_account_id, reason, evidence_references_json, corrects_revision,
            state, effective_from, effective_to, recorded_at, attributes_json
          FROM ${companyResourceRevisions}
          WHERE organization_id = ${query.organizationId} AND resource_type = ${query.type} AND resource_id = ${query.id}
            AND revision > ${query.afterRevision}
            AND organization_revision <= coalesce(${query.throughRevision}, (SELECT revision FROM ${companyOrganizations} WHERE id = ${query.organizationId}))
          ORDER BY revision LIMIT ${query.limit + 1}`,
        ),
      ])

      const organization = z
        .array(z.object({ revision: z.number().int().nonnegative() }))
        .parse(pages[0]?.results)

      const currentRevision = organization[0]?.revision

      if (currentRevision === undefined) {
        return new Error("Company organization is unavailable")
      }

      const throughRevision = query.throughRevision ?? currentRevision

      if (throughRevision > currentRevision) {
        return new CompanySnapshotRevisionError()
      }

      const records: Array<{
        change: CompanyChangeRecordEntity
        resource: ReturnType<ResourceRevisionValue["toProps"]>
      }> = []

      for (const row of z.array(rowSchema).parse(pages[1]?.results)) {
        const change = this.restore(row)
        const attributes: unknown = JSON.parse(row.attributes_json)

        if (attributes === null || typeof attributes !== "object" || Array.isArray(attributes)) {
          return new Error("Invalid Company resource attributes")
        }

        const resource = ResourceRevisionValue.restore({
          organizationId: query.organizationId,
          type: change.resource_type,
          id: change.resource_id,
          revision: change.revision,
          state: change.state,
          effectiveFrom: CalendarDateValue.restore(change.effective_from),
          effectiveTo:
            change.effective_to === null ? null : CalendarDateValue.restore(change.effective_to),
          attributes: { ...attributes },
        })

        if (resource instanceof Error) {
          return resource
        }

        records.push({ change: change, resource: resource.toProps() })
      }

      const page = splitPage(records, query.limit)

      return {
        organizationId: query.organizationId,
        throughRevision,
        data: page.items,
        hasMore: page.nextAfter !== null,
        nextAfterRevision: page.items.at(-1)?.resource.revision ?? query.afterRevision,
      }
    } catch (cause) {
      return new Error("Company resource history is unavailable", { cause })
    }
  }

  private restore(row: z.infer<typeof rowSchema>) {
    return new CompanyChangeRecordEntity({
      ...omitKeys(row, ["evidence_references_json", "attributes_json"]),
      evidence_references: JSON.parse(row.evidence_references_json),
    })
  }
}
