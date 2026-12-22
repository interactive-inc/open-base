import type { Context } from "@open-base/core/lib/database/execution-context"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { CompanyReportingRelationsReadAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/company-reporting-relations-read.adapter"
import { CanonicalOrganizationAuthorityEvidenceAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/canonical-organization-authority-evidence.adapter"
import { ResolveOrganizationAuthority } from "@open-base/core/company/organization/lib/workforce/resolve-organization-authority"
import { WorkforceSnapshotChangedError } from "@open-base/core/company/workforce/domain/errors"
import type {
  OrganizationalAuthorityCandidateResolution,
  OrganizationalAuthorityCriterion as ProcedureCriterion,
} from "@open-base/core/company/organization/domain/values/organizational-authority-candidate.value"
import type { OrganizationalAuthorityCriterion } from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { workforceResponsibilityType } from "@open-base/core/company/workforce/lib/workforce-responsibility-type"
import type {
  EmployeeId,
  OrganizationUnitId,
} from "@open-base/core/company/kernel/lib/workforce-id"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import {
  CompanyOperationError,
  CompanyConflictError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

type EmployeeRow = Readonly<{ id: EmployeeId; code: string | null }>

type CanonicalCriteria = Readonly<{
  criteria: ReadonlyArray<OrganizationalAuthorityCriterion>
  indexes: ReadonlyArray<number>
}>

function toCriteria(props: {
  criteria: ReadonlyArray<ProcedureCriterion>
  employeeRows: ReadonlyArray<EmployeeRow>
  targetDepartmentCode: string | null
  organizationUnitIdsByCode: ReadonlyMap<string, OrganizationUnitId>
}): CanonicalCriteria | CompanyOperationError {
  const organizationUnitId = (code: string) => props.organizationUnitIdsByCode.get(code)
  const byCode = new Map(
    props.employeeRows.flatMap((employee) =>
      employee.code === null ? [] : [[employee.code, employee.id]],
    ),
  )
  const criteria: OrganizationalAuthorityCriterion[] = []
  const indexes: number[] = []

  for (const entry of props.criteria.entries()) {
    if (entry[1].kind === "employee") {
      const employeeId = byCode.get(entry[1].employeeCode)
      if (employeeId === undefined) {
        return new CompanyConflictError(
          "判断資格の従業員を解決できません",
          "organizational_authority_employee_reference_missing",
        )
      }
      criteria.push({ kind: "employee", employeeId })
    } else if (entry[1].kind === "department_manager") {
      criteria.push({ kind: "subject_organization_manager" })
    } else if (entry[1].kind === "target_department_manager") {
      if (props.targetDepartmentCode === null) {
        return new CompanyConflictError(
          "対象組織が指定されていません",
          "organizational_authority_organization_reference_missing",
        )
      }
      const targetOrganizationUnitId = organizationUnitId(props.targetDepartmentCode)
      if (targetOrganizationUnitId === undefined) {
        return new CompanyConflictError(
          "対象組織を解決できません",
          "organizational_authority_organization_reference_missing",
        )
      }
      criteria.push({
        kind: "target_organization_manager",
        organizationUnitId: targetOrganizationUnitId,
      })
    } else if (entry[1].kind === "responsibility") {
      const scopedOrganizationUnitId =
        entry[1].organizationUnitCode === null
          ? null
          : organizationUnitId(entry[1].organizationUnitCode)
      if (scopedOrganizationUnitId === undefined) {
        return new CompanyConflictError(
          "判断資格の組織を解決できません",
          "organizational_authority_organization_reference_missing",
        )
      }
      criteria.push({
        kind: "responsibility",
        responsibilityType: workforceResponsibilityType.restoreWorkforceResponsibilityType(
          entry[1].responsibilityType,
        ),
        organizationUnitId: scopedOrganizationUnitId,
      })
    } else {
      criteria.push({ kind: entry[1].kind })
    }
    indexes.push(entry[0])
  }

  return { criteria, indexes }
}

type ResolutionInput = {
  subjectEmployeeId: EmployeeId | null
  criteria: ReadonlyArray<ProcedureCriterion>
  employeeRows: ReadonlyArray<EmployeeRow>
  targetDepartmentCode: string | null
  asOf: string
}

export class ResolveCanonicalOrganizationAuthorityAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** canonical Company snapshotと共通Application serviceから既存内部wireを構成する。 */
  async resolveCanonicalOrganizationAuthority(
    input: ResolutionInput,
  ): Promise<OrganizationalAuthorityCandidateResolution | CompanyOperationError> {
    // 組織単位の ID は組織コードから組み立てず、判定日に有効な組織単位の期間からコードで引く。
    const asOf = CalendarDateValue.restore(input.asOf)
    const organizationUnitIdsByCode = new Map<string, OrganizationUnitId>()

    if (
      input.targetDepartmentCode !== null ||
      input.criteria.some(
        (criterion) =>
          criterion.kind === "responsibility" && criterion.organizationUnitCode !== null,
      )
    ) {
      const organization = await new ReadOrganizationUnits(this.c).readSnapshot(asOf)

      if (!organization.ok) {
        return new CompanyUnexpectedError("組織単位を読み取れません", { cause: organization.cause })
      }

      for (const unit of organization.snapshot.units) {
        if (!unit.isVoid && new HalfOpenPeriod(unit).containsDate(asOf)) {
          organizationUnitIdsByCode.set(unit.code, unit.organizationUnitId)
        }
      }
    }

    const canonicalCriteria = toCriteria({ ...input, organizationUnitIdsByCode })

    if (canonicalCriteria instanceof CompanyOperationError) {
      return canonicalCriteria
    }

    const result = await new ResolveOrganizationAuthority({
      organization: new ReadOrganizationUnits(this.c),
      workforce: new ReadOrganizationWorkforceSnapshot(this.c),
      reporting: new CompanyReportingRelationsReadAdapter(this.c),
    }).execute({
      subjectEmployeeId: input.subjectEmployeeId,
      criteria: canonicalCriteria.criteria,
      asOf,
    })

    if (result.kind === "unavailable") {
      if (result.cause instanceof WorkforceSnapshotChangedError) {
        return new CompanyConflictError(
          "組織 revision が変化したため判断資格を固定できません",
          "organization_revision_conflict",
          { cause: result.cause },
        )
      }

      return new CompanyUnexpectedError("組織資格のsnapshotを固定できません", {
        cause: result.cause,
      })
    }

    if (result.kind === "invalid") {
      return new CompanyConflictError(
        "組織投影が不整合なため判断資格を固定できません",
        "code" in result.error ? String(result.error.code) : "lifecycle_projection_mismatch",
        { cause: result.error },
      )
    }

    const candidates: OrganizationalAuthorityCandidateResolution["candidates"][number][] = []

    for (const candidate of result.resolution.candidates) {
      const criterionIndex = canonicalCriteria.indexes[candidate.qualification.criterionIndex]

      if (criterionIndex === undefined) {
        return new CompanyUnexpectedError("組織資格の条件を解決できません")
      }

      candidates.push({
        employeeId: candidate.employeeId,
        accountId: zAccountId.parse(String(candidate.accountId)),
        qualification: {
          criterionIndex,
          evidence: {
            ...new CanonicalOrganizationAuthorityEvidenceAdapter(this.c).serialize(
              candidate.qualification.evidence,
            ),
            system_account_id: candidate.accountId,
          },
        },
      })
    }

    return {
      snapshot: {
        schemaVersion: 1,
        source: "lifecycle",
        asOf: result.resolution.snapshot.asOf,
        organizationRevision: result.resolution.snapshot.organizationRevision,
        companyRevision: result.resolution.snapshot.companyRevision,
      },
      candidates,
    }
  }
}
