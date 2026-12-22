import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  companyOrganizations,
  companyResourceRevisions,
} from "@open-base/core/database/schema/company/revision/journal"
import { sql } from "drizzle-orm"
import { z } from "zod"
import {
  ResourceRevisionValue,
  type CompanyJsonObject,
} from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyChangeRecordEntity } from "@open-base/core/company/revision/domain/entities/company-change-record.entity"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanySnapshotRevisionError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyResourceType } from "@open-base/core/company/revision/lib/company-resource-type"

type Query = Readonly<{
  organizationId: string
  type: CompanyResourceType
  id: string
  afterRevision: number
  throughRevision: number | null
  limit: number
}>

const resourceRowSchema = z.object({ attributes_json: z.string() })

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

      for (const row of z.array(z.unknown()).parse(pages[1]?.results)) {
        const change = CompanyChangeRecordEntity.restore(row)

        if (change instanceof Error) {
          return change
        }

        const resourceRow = resourceRowSchema.parse(row)
        const attributes: unknown = JSON.parse(resourceRow.attributes_json)

        if (attributes === null || typeof attributes !== "object" || Array.isArray(attributes)) {
          return new Error("Invalid Company resource attributes")
        }

        const resource = ResourceRevisionValue.create({
          organizationId: query.organizationId,
          type: change.resource_type,
          id: change.resource_id,
          revision: change.revision,
          state: change.state,
          effectiveFrom: CalendarDateValue.restore(change.effective_from),
          effectiveTo:
            change.effective_to === null ? null : CalendarDateValue.restore(change.effective_to),
          attributes: attributes as CompanyJsonObject,
        })

        if (resource instanceof Error) {
          return resource
        }

        records.push({ change: change, resource: resource.toProps() })
      }

      const hasMore = records.length > query.limit
      const data = records.slice(0, query.limit)

      return {
        organizationId: query.organizationId,
        throughRevision,
        data,
        hasMore,
        nextAfterRevision: data.at(-1)?.resource.revision ?? query.afterRevision,
      }
    } catch (cause) {
      return new Error("Company resource history is unavailable", { cause })
    }
  }
}
