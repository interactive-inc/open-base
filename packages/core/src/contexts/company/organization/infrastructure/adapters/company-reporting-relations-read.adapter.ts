import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type ReportingRelation = Extract<ManagementRelation, Readonly<{ reportingRelationId: unknown }>>

type ReadFailure = Readonly<{ ok: false; cause: unknown }>

/** 既定organizationの業務台帳へ、公開APIと同じ時点選択で指揮命令を渡す。 */
export class CompanyReportingRelationsReadAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async readSnapshot(asOf: CalendarDate): Promise<
    | Readonly<{
        ok: true
        companyRevision: number
        relations: ReadonlyArray<ReportingRelation>
      }>
    | ReadFailure
  > {
    try {
      const result = await new ReadCompanyResources(this.c).findMany({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        types: ["reporting-relation"],
        effectiveOn: asOf,
      })

      if (!result.ok) {
        return result
      }

      const relations: ReportingRelation[] = []

      for (const resource of result.resources) {
        const employeeId = resource.readText("employeeId")
        const managerEmployeeId = resource.readText("managerEmployeeId")
        const organizationUnitId = resource.readText("organizationUnitId")

        if (employeeId === null || managerEmployeeId === null || organizationUnitId === null) {
          return {
            ok: false,
            cause: new Error("Company reporting relation references are missing"),
          }
        }

        relations.push({
          employeeId: WorkforceIdValue.restoreOpaque("employee", employeeId),
          managerEmployeeId: WorkforceIdValue.restoreOpaque("employee", managerEmployeeId),
          organizationUnitId: WorkforceIdValue.restoreOpaque(
            "organization_unit",
            organizationUnitId,
          ),
          reportingRelationId: resource.id,
          reportingRelationRevision: resource.revision,
          asOf,
        })
      }

      return { ok: true, companyRevision: result.organizationRevision, relations }
    } catch (cause) {
      return { ok: false, cause }
    }
  }

  async readRevision(): Promise<Readonly<{ ok: true; revision: number }> | ReadFailure> {
    try {
      const revision = await toD1Statement(
        this.c.env.DB,
        sql`SELECT revision FROM company_organizations WHERE id = ${CompanyOrganizationIdValue.DEFAULT}`,
      ).first<number>("revision")

      if (revision === null) {
        return { ok: true, revision: 0 }
      }

      if (!Number.isSafeInteger(revision) || revision < 0) {
        return { ok: false, cause: new Error("Company organization revision is invalid") }
      }

      return { ok: true, revision }
    } catch (cause) {
      return { ok: false, cause }
    }
  }
}
