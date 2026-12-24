import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { z } from "zod"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const date = z.string().refine(CalendarDateValue.isValid)

type ResponsibilityHistory = Readonly<{
  versions: ReadonlyArray<ResourceRevisionValue>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

/** 公開責務の全revisionと訂正を同じ属性・日付契約で復元する。 */
export class CompanyResponsibilityResourceHistoryAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(
    resource: Readonly<{ organizationId: string; id: string }>,
  ): Promise<ResponsibilityHistory | Error> {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT revision, state, effective_from, effective_to, attributes_json, corrects_revision
      FROM company_resource_revisions WHERE organization_id = ${resource.organizationId} AND resource_type = 'responsibility-assignment' AND resource_id = ${resource.id}
      ORDER BY revision`,
    ).all()

    if (!rows.success) {
      return new Error("failed to read responsibility resource history")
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

    const versions: ResourceRevisionValue[] = []
    const corrections: CompanyResourceCorrection[] = []

    for (const row of parsed.data) {
      const attributes = z.record(z.string(), z.json()).safeParse(JSON.parse(row.attributes_json))

      if (!attributes.success) {
        return attributes.error
      }

      const entity = ResourceRevisionValue.create({
        organizationId: resource.organizationId,
        type: "responsibility-assignment",
        id: resource.id,
        revision: row.revision,
        state: row.state,
        effectiveFrom: row.effective_from,
        effectiveTo: row.effective_to,
        attributes: attributes.data,
      })

      if (entity instanceof Error) {
        return entity
      }

      versions.push(entity)

      if (row.corrects_revision !== null) {
        corrections.push({
          type: entity.type,
          id: entity.id,
          revision: entity.revision,
          correctsRevision: row.corrects_revision,
        })
      }
    }

    return { versions, corrections }
  }
}
