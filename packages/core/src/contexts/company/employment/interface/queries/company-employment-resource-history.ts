import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { z } from "zod"

const date = z.string().refine(CalendarDateValue.isValid)

export type CompanyEmploymentResourceHistoryEntry = ResourceRevisionInput &
  Readonly<{ correctsRevision: number | null }>

/** 公開雇用の全revisionを同じ属性・日付契約で復元する。 */
export class CompanyEmploymentResourceHistory {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(
    resource: Readonly<{ organizationId: string; id: string }>,
  ): Promise<ReadonlyArray<CompanyEmploymentResourceHistoryEntry> | Error> {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT revision, state, effective_from, effective_to, attributes_json, corrects_revision
      FROM company_resource_revisions WHERE organization_id = ${resource.organizationId} AND resource_type = 'employment' AND resource_id = ${resource.id}
      ORDER BY revision`,
    ).all()

    if (!rows.success) {
      return new Error("failed to read employment resource history")
    }

    const parsed = z
      .array(
        z.object({
          revision: z.number().int().positive(),
          state: z.enum(["active", "void"]),
          effective_from: date,
          effective_to: date.nullable(),
          attributes_json: z.string(),
          corrects_revision: z.number().int().positive().nullable(),
        }),
      )
      .safeParse(rows.results)

    if (!parsed.success) {
      return parsed.error
    }

    const history: CompanyEmploymentResourceHistoryEntry[] = []

    for (const row of parsed.data) {
      const attributes = z.record(z.string(), z.json()).safeParse(JSON.parse(row.attributes_json))

      if (!attributes.success) {
        return attributes.error
      }

      const resourceProps: CompanyEmploymentResourceHistoryEntry = {
        organizationId: resource.organizationId,
        type: "employment",
        id: resource.id,
        revision: row.revision,
        state: row.state,
        effectiveFrom: row.effective_from,
        effectiveTo: row.effective_to,
        attributes: attributes.data,
        correctsRevision: row.corrects_revision,
      }

      history.push(resourceProps)
    }

    return history
  }
}
