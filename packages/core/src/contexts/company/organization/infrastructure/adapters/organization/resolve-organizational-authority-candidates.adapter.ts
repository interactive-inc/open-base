import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { restoreCalendarDate } from "@open-base/core/company/kernel/domain/definitions/restore-calendar-date.definition"
import type {
  OrganizationalAuthorityCandidateResolution,
  OrganizationalAuthorityCriterion,
  OrganizationalAuthoritySnapshot,
} from "@open-base/core/company/organization/domain/definitions/organizational-authority-candidate.definition"
import { ResolveCanonicalOrganizationAuthorityAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/resolve-canonical-organization-authority.adapter"
import { CompanyReportingRelationsReadAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/company-reporting-relations-read.adapter"
import { listEmployeeIdentifiers } from "@open-base/core/company/workforce/interface/queries/list-employee-identifiers"
import type { CompanyContext } from "@open-base/core/company/workforce/configuration/company-context"
import {
  CompanyOperationError,
  CompanyConflictError,
  CompanyUnavailableError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { sql } from "drizzle-orm"
import { organizationLifecycleState } from "@open-base/core/database/schema/company/organization/lifecycle"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

async function readOrganizationRevision(
  c: CompanyContext,
): Promise<number | CompanyOperationError> {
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
  c: CompanyContext,
  resolvedAt: string,
): Promise<OrganizationalAuthoritySnapshot | CompanyOperationError> {
  const asOf = resolveCompanyBusinessDate({
    now: resolvedAt,
    timeZone: c.env.COMPANY_TIME_ZONE,
  })
  if (typeof asOf !== "string") {
    return new CompanyUnexpectedError("判断資格の基準日を解決できません", { cause: asOf })
  }

  const organizationRevision = await readOrganizationRevision(c)
  const companyRevision = await new CompanyReportingRelationsReadAdapter(c.env.DB).readRevision()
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

/** canonical Company組織だけから判断候補と変更不能な証拠snapshotを解決する。 */
async function resolveOrganizationalAuthorityCandidates(props: {
  c: CompanyContext
  subjectEmployeeId: EmployeeId | null
  criteria: ReadonlyArray<OrganizationalAuthorityCriterion>
  resolvedAt: string
  targetDepartmentCode?: string | null
}): Promise<OrganizationalAuthorityCandidateResolution | CompanyOperationError> {
  const snapshot = await resolveSnapshot(props.c, props.resolvedAt)
  if (snapshot instanceof CompanyOperationError) return snapshot

  try {
    const employeeIds = await listEmployeeIdentifiers(props.c.var.database)
    const directory = await openCompanyEmployeeDirectory({
      env: props.c.env,
      asOf: restoreCalendarDate(snapshot.asOf),
    }).findForEmployeeIds(employeeIds.map((employee) => employee.id))
    if (directory instanceof Error)
      return new CompanyUnavailableError(
        "従業員情報を読み出せません",
        "organization_snapshot_unavailable",
        { cause: directory },
      )
    const employeeRows = directory.map((employee) => ({
      id: employee.id,
      code: employee.employeeCode,
    }))
    const resolution = await new ResolveCanonicalOrganizationAuthorityAdapter({
      c: props.c,
      subjectEmployeeId: props.subjectEmployeeId,
      criteria: props.criteria,
      employeeRows,
      targetDepartmentCode: props.targetDepartmentCode ?? null,
      asOf: snapshot.asOf,
    }).resolveCanonicalOrganizationAuthority()
    if (resolution instanceof CompanyOperationError) return resolution

    const finalOrganizationRevision = await readOrganizationRevision(props.c)
    if (finalOrganizationRevision instanceof CompanyOperationError) return finalOrganizationRevision
    const finalCompanyRevision = await new CompanyReportingRelationsReadAdapter(
      props.c.env.DB,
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
type ResolveOrganizationalAuthorityCandidatesAdapterContext = {
  c: CompanyContext
  subjectEmployeeId: EmployeeId | null
  criteria: ReadonlyArray<OrganizationalAuthorityCriterion>
  resolvedAt: string
  targetDepartmentCode?: string | null
}
type Context = ResolveOrganizationalAuthorityCandidatesAdapterContext

export class ResolveOrganizationalAuthorityCandidatesAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async resolveOrganizationalAuthorityCandidates(): Promise<
    OrganizationalAuthorityCandidateResolution | CompanyOperationError
  > {
    return resolveOrganizationalAuthorityCandidates(this.c)
  }
}
