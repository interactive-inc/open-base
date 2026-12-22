import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import type {
  CompanyReportingRelationsReadPort,
  CompanyReportingRelationsReadResult,
} from "@open-base/core/company/organization/interface/ports/company-reporting-relations-read"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { OrganizationalAuthorityReportingRelationEvidence } from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 既定organizationの業務台帳へ、公開APIと同じ時点選択で指揮命令を渡す。 */
export class CompanyReportingRelationsReadAdapter implements CompanyReportingRelationsReadPort {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async readSnapshot(asOf: CalendarDate): Promise<CompanyReportingRelationsReadResult> {
    try {
      const result = await new ReadCompanyResources(this.c).findMany({
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        types: ["reporting-relation"],
        effectiveOn: asOf,
      })

      if (!result.ok) {
        return result
      }

      const relations: OrganizationalAuthorityReportingRelationEvidence[] = []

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
          employeeId: restoreOpaqueWorkforceId("employee", employeeId),
          managerEmployeeId: restoreOpaqueWorkforceId("employee", managerEmployeeId),
          organizationUnitId: restoreOpaqueWorkforceId("organization_unit", organizationUnitId),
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

  async readRevision(): ReturnType<CompanyReportingRelationsReadPort["readRevision"]> {
    try {
      const revision = await toD1Statement(
        this.c.env.DB,
        sql`SELECT revision FROM company_organizations WHERE id = ${COMPANY_DEFAULT_ORGANIZATION_ID}`,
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
