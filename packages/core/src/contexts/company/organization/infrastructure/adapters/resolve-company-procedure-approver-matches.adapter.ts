import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WorkflowApproverMatch } from "@open-base/core/company/organization/domain/values/company-procedure-approver.value"
import type { CompanyProcedureStep } from "@open-base/core/company/organization/domain/values/company-procedure-step.value"
import type { ProcedureAuthorityCriterion } from "@open-base/core/company/organization/domain/values/procedure-authority-criterion.value"
import { ResolveOrganizationalAuthorityCandidatesAdapter } from "@open-base/core/company/organization/infrastructure/adapters/resolve-organizational-authority-candidates.adapter"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

function toCompanyCriterion(
  selector: CompanyProcedureStep["approvers"][number],
): ProcedureAuthorityCriterion {
  if (selector.type === "employee") {
    return { kind: "employee", employeeCode: selector.employee_code }
  }

  if (selector.type === "responsibility") {
    return {
      kind: "responsibility",
      responsibilityType: selector.responsibility_type,
      organizationUnitCode: selector.organization_unit_code,
    }
  }

  return { kind: selector.type }
}

type ResolutionInput = {
  applicantEmployeeId: EmployeeId | null
  selectors: ReadonlyArray<CompanyProcedureStep["approvers"][number]>
  resolvedAt: string
  targetDepartmentCode?: string | null
}

export class ResolveCompanyProcedureApproverMatchesAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async resolveWorkflowApproverMatches(
    input: ResolutionInput,
  ): Promise<ReadonlyArray<WorkflowApproverMatch> | Error> {
    const resolution = await new ResolveOrganizationalAuthorityCandidatesAdapter(
      this.c,
    ).resolveOrganizationalAuthorityCandidates({
      subjectEmployeeId: input.applicantEmployeeId,
      criteria: input.selectors.map(toCompanyCriterion),
      resolvedAt: input.resolvedAt,
      targetDepartmentCode: input.targetDepartmentCode,
    })

    if (resolution instanceof Error) {
      return resolution
    }

    const matches: WorkflowApproverMatch[] = []

    for (const candidate of resolution.candidates) {
      const selector = input.selectors[candidate.qualification.criterionIndex]

      if (selector === undefined) {
        return new Error("Company authority resolution returned an unknown criterion")
      }

      matches.push({
        employeeId: candidate.employeeId,
        accountId: candidate.accountId,
        provenance: {
          selector_index: candidate.qualification.criterionIndex,
          selector,
          evidence: {
            ...candidate.qualification.evidence,
            authority_snapshot: {
              schema_version: resolution.snapshot.schemaVersion,
              source: resolution.snapshot.source,
              as_of: resolution.snapshot.asOf,
              organization_revision: resolution.snapshot.organizationRevision,
              ...(resolution.snapshot.companyRevision === undefined
                ? {}
                : {
                    company_revision: resolution.snapshot.companyRevision,
                  }),
            },
          },
        },
      })
    }

    return matches
  }
}
