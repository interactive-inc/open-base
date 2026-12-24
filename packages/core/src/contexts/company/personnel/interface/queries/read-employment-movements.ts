import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { CompanyEmploymentMovementsValue } from "@open-base/core/company/employment/domain/values/company-employment-movements.value"
import { CompanySnapshotRevisionError } from "@open-base/core/company/kernel/domain/errors"
import { z } from "zod"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const rowSchema = z.object({
  resource_id: z.string(),
  revision: z.number().int().positive(),
  state: z.enum(["active", "void"]),
  effective_from: z.string(),
  effective_to: z.string().nullable(),
  attributes_json: z.string(),
  corrects_revision: z.number().int().positive().nullable(),
})

type HistoricalEmployment = CompanyResourceDraft & Readonly<{ correctsRevision: number | null }>

type Props = Readonly<{
  organizationId: string
  organizationRevision: number
  from: string
  through: string
}>

/** 指定した会社版までの公開雇用履歴だけから、連続在籍の開始・終了を読む。 */
export class ReadEmploymentMovements {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<CompanyEmploymentMovementsValue | Error> {
    if (!Number.isSafeInteger(props.organizationRevision) || props.organizationRevision < 0) {
      return new CompanySnapshotRevisionError()
    }

    try {
      const snapshot = await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision FROM company_organizations WHERE id = ${props.organizationId}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT resource_id, revision, state, effective_from, effective_to, attributes_json, corrects_revision
          FROM company_resource_revisions
          WHERE organization_id = ${props.organizationId} AND resource_type = 'employment' AND organization_revision <= ${props.organizationRevision}
          ORDER BY resource_id, revision`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT count(*) AS missing FROM company_employments employment
          LEFT JOIN company_workforce_resource_bindings binding
            ON binding.resource_type = 'employment' AND binding.resource_id = employment.id
          WHERE (binding.organization_id = ${props.organizationId} OR (binding.organization_id IS NULL AND ${props.organizationId} = ${CompanyOrganizationIdValue.DEFAULT}))
            AND NOT EXISTS (SELECT 1 FROM company_resource_revisions creation
              WHERE creation.organization_id = ${props.organizationId} AND creation.resource_type = 'employment'
                AND creation.resource_id = employment.id AND creation.revision = 1
                AND creation.organization_revision > ${props.organizationRevision}
                AND json_extract(creation.attributes_json, '$.employeeId') = employment.employee_id)
            AND NOT EXISTS (SELECT 1 FROM company_resource_revisions resource
              WHERE resource.organization_id = ${props.organizationId} AND resource.resource_type = 'employment'
                AND resource.resource_id = employment.id AND resource.organization_revision <= ${props.organizationRevision}
                AND json_extract(resource.attributes_json, '$.employeeId') = employment.employee_id)`,
        ),
      ])

      if (snapshot.length !== 3 || snapshot.some((part) => !part.success)) {
        return new Error("failed to read company employment movement snapshot")
      }

      const organization = z
        .object({ revision: z.number().int().nonnegative() })
        .safeParse(snapshot[0]?.results[0])

      if (!organization.success || organization.data.revision < props.organizationRevision) {
        return new CompanySnapshotRevisionError()
      }

      const coverage = z
        .object({ missing: z.number().int().nonnegative() })
        .safeParse(snapshot[2]?.results[0])

      if (!coverage.success || coverage.data.missing !== 0) {
        return new Error("company employment history migration is incomplete")
      }

      const rows = z.array(rowSchema).safeParse(snapshot[1]?.results)

      if (!rows.success) {
        return rows.error
      }

      const histories = new Map<string, HistoricalEmployment[]>()

      for (const row of rows.data) {
        const attributes = z.record(z.string(), z.json()).safeParse(JSON.parse(row.attributes_json))

        if (!attributes.success) {
          return attributes.error
        }

        const history = histories.get(row.resource_id) ?? []

        history.push({
          organizationId: props.organizationId,
          type: "employment",
          id: row.resource_id,
          revision: row.revision,
          state: row.state,
          effectiveFrom: CalendarDateValue.restore(row.effective_from),
          effectiveTo:
            row.effective_to === null ? null : CalendarDateValue.restore(row.effective_to),
          attributes: attributes.data,
          correctsRevision: row.corrects_revision,
        })

        histories.set(row.resource_id, history)
      }

      return CompanyEmploymentMovementsValue.create({
        histories: [...histories.values()],
        from: props.from,
        through: props.through,
      })
    } catch (cause) {
      return new Error("failed to read company employment movements", { cause })
    }
  }
}
