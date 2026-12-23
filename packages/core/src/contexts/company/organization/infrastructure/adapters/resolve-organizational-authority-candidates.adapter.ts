import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { ProcedureAuthorityCriterion } from "@open-base/core/company/organization/domain/values/procedure-authority-criterion.value"
import { ResolveCanonicalOrganizationAuthorityAdapter } from "@open-base/core/company/organization/infrastructure/adapters/resolve-canonical-organization-authority.adapter"
import { CompanyReportingRelationsReadAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-reporting-relations-read.adapter"
import { ListEmployeeIdentifiers } from "@open-base/core/company/workforce/interface/queries/list-employee-identifiers"
import {
  CompanyOperationError,
  CompanyConflictError,
  CompanyUnavailableError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { sql } from "drizzle-orm"
import { organizationLifecycleState } from "@open-base/core/database/schema/company/organization/lifecycle"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Resolution = Exclude<
  Awaited<
    ReturnType<
      ResolveCanonicalOrganizationAuthorityAdapter["resolveCanonicalOrganizationAuthority"]
    >
  >,
  Error
>

async function readOrganizationRevision(c: Context): Promise<number | CompanyOperationError> {
  try {
    const revision = await toD1Statement(
      c.env.DB,
      sql`SELECT revision FROM ${organizationLifecycleState} WHERE id = 1`,
    ).first<number>("revision")

    return revision === null
      ? new CompanyUnavailableError(
          "組織 revision がありません",
          "organization_snapshot_unavailable",
        )
      : revision
  } catch (cause) {
    return new CompanyUnavailableError(
      "組織 revision を読み出せません",
      "organization_snapshot_unavailable",
      { cause },
    )
  }
}

async function resolveSnapshot(
  c: Context,
  resolvedAt: string,
): Promise<Resolution["snapshot"] | CompanyOperationError> {
  const asOf = new ResolveCompanyBusinessDateService().resolve({
    now: resolvedAt,
    timeZone: c.env.COMPANY_TIME_ZONE,
  })
  if (typeof asOf !== "string") {
    return new CompanyUnexpectedError("判断資格の基準日を解決できません", { cause: asOf })
  }

  const organizationRevision = await readOrganizationRevision(c)
  const companyRevision = await new CompanyReportingRelationsReadAdapter(c).readRevision()
  if (!companyRevision.ok) {
    return new CompanyUnavailableError(
      "Company revisionを読み出せません",
      "organization_snapshot_unavailable",
      { cause: companyRevision.cause },
    )
  }
  return organizationRevision instanceof CompanyOperationError
    ? organizationRevision
    : {
        schemaVersion: 1,
        source: "lifecycle",
        asOf,
        organizationRevision,
        companyRevision: companyRevision.revision,
      }
}

function revisionConflict(): CompanyConflictError {
  return new CompanyConflictError(
    "組織 revision が変化したため判断資格を固定できません",
    "organization_revision_conflict",
  )
}

type ResolutionInput = {
  subjectEmployeeId: EmployeeId | null
  criteria: ReadonlyArray<ProcedureAuthorityCriterion>
  resolvedAt: string
  targetDepartmentCode?: string | null
}

export class ResolveOrganizationalAuthorityCandidatesAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** canonical Company組織だけから判断候補と変更不能な証拠snapshotを解決する。 */
  async resolveOrganizationalAuthorityCandidates(
    input: ResolutionInput,
  ): Promise<Resolution | CompanyOperationError> {
    const snapshot = await resolveSnapshot(this.c, input.resolvedAt)

    if (snapshot instanceof CompanyOperationError) {
      return snapshot
    }

    try {
      const employeeIds = await new ListEmployeeIdentifiers(this.c).execute()

      const directory = await new CompanyEmployeeDirectory(this.c).findForEmployeeIds(
        employeeIds.map((employee) => employee.id),
        CalendarDateValue.restore(snapshot.asOf),
      )

      if (directory instanceof Error) {
        return new CompanyUnavailableError(
          "従業員情報を読み出せません",
          "organization_snapshot_unavailable",
          { cause: directory },
        )
      }

      const employeeRows = directory.map((employee) => ({
        id: employee.id,
        code: employee.employeeCode,
      }))

      const resolution = await new ResolveCanonicalOrganizationAuthorityAdapter(
        this.c,
      ).resolveCanonicalOrganizationAuthority({
        subjectEmployeeId: input.subjectEmployeeId,
        criteria: input.criteria,
        employeeRows,
        targetDepartmentCode: input.targetDepartmentCode ?? null,
        asOf: snapshot.asOf,
      })

      if (resolution instanceof CompanyOperationError) {
        return resolution
      }

      const finalOrganizationRevision = await readOrganizationRevision(this.c)

      if (finalOrganizationRevision instanceof CompanyOperationError) {
        return finalOrganizationRevision
      }

      const finalCompanyRevision = await new CompanyReportingRelationsReadAdapter(
        this.c,
      ).readRevision()

      if (!finalCompanyRevision.ok) {
        return new CompanyUnavailableError(
          "Company revisionを読み出せません",
          "organization_snapshot_unavailable",
          { cause: finalCompanyRevision.cause },
        )
      }

      if (
        snapshot.organizationRevision !== resolution.snapshot.organizationRevision ||
        finalOrganizationRevision !== resolution.snapshot.organizationRevision ||
        snapshot.companyRevision !== resolution.snapshot.companyRevision ||
        finalCompanyRevision.revision !== resolution.snapshot.companyRevision
      ) {
        return revisionConflict()
      }

      return resolution
    } catch (cause) {
      return new CompanyUnexpectedError("組織上の判断資格を解決できません", { cause })
    }
  }
}
