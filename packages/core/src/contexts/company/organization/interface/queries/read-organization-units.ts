import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import {
  InvalidOrganizationLifecycleStateError,
  InvalidOrganizationUnitProjectionError,
} from "@open-base/core/company/organization/domain/errors"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { OrganizationUnitSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-unit-snapshot.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { sql } from "drizzle-orm"
import { z } from "zod"

const revisionSchema = z.object({
  company: z.number().int().nonnegative().nullable(),
  organization: z.number().int().nonnegative(),
})

const unitSchema = z.object({
  id: z.string(),
  revision: z.number().int().positive(),
  effective_from: z.string().refine(CalendarDateValue.isValid),
  effective_to: z.string().refine(CalendarDateValue.isValid).nullable(),
  attributes_json: z.string(),
})

/** 会社の台帳から、組織単位の期間を版と一緒に読む。 */
export class ReadOrganizationUnits {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findActiveOn(id: string, on: CalendarDate) {
    const snapshot = await this.readSnapshot()

    if (snapshot instanceof Error) {
      throw new UnavailableError("organization_unavailable", "organization_unavailable", {
        cause: snapshot,
      })
    }

    const unit = snapshot.findActiveOn(id, on)

    return unit ? { unit, revision: snapshot.revision } : null
  }

  async isActiveOn(id: string, on: CalendarDate) {
    return (await this.findActiveOn(id, on)) !== null
  }

  /** 組織単位は一つの記録が一つの期間なので、最新の版だけを読めば全ての期間になる。 */
  async readSnapshot(): Promise<OrganizationUnitSnapshotValue | Error> {
    try {
      const results = await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision AS organization,
              (SELECT revision FROM company_organizations WHERE id = ${CompanyOrganizationIdValue.DEFAULT}) AS company
            FROM company_organization_lifecycle_states WHERE id = 1`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT resource_id AS id, revision, effective_from, effective_to, attributes_json
            FROM company_resource_heads
            WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT}
              AND resource_type = 'organization-unit' AND state = 'active'
            ORDER BY effective_from, resource_id`,
        ),
      ])

      const revisions = revisionSchema.safeParse(results[0]?.results[0])

      if (!revisions.success) {
        return new InvalidOrganizationLifecycleStateError()
      }

      return new OrganizationUnitSnapshotValue({
        companyRevision: revisions.data.company ?? 0,
        revision: revisions.data.organization,
        units: z
          .array(unitSchema)
          .parse(results[1]?.results)
          .map((row) => this.toUnit(row)),
      })
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("organization is unavailable", { cause })
    }
  }

  private toUnit(row: z.infer<typeof unitSchema>): OrganizationUnitPeriodValue {
    const resource = ResourceRevisionValue.restore({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type: "organization-unit",
      id: row.id,
      revision: row.revision,
      state: "active",
      effectiveFrom: row.effective_from,
      effectiveTo: row.effective_to,
      attributes: JSON.parse(row.attributes_json),
    })

    const unit =
      resource instanceof Error ? null : OrganizationUnitPeriodValue.fromResource(resource)

    if (unit === null) {
      throw new InvalidOrganizationUnitProjectionError()
    }

    return unit
  }
}
