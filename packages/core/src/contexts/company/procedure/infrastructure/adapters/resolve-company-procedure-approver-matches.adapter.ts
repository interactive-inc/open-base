import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WorkflowApproverMatch } from "@open-base/core/company/procedure/domain/values/company-procedure-approver.value"
import type { CompanyProcedureStep } from "@open-base/core/company/procedure/domain/values/company-procedure-step.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import type { ProcedureAuthorityCriterion } from "@open-base/core/company/organization/domain/values/procedure-authority-criterion.value"
import { ReadOrganizationalAuthorityCandidates } from "@open-base/core/company/organization/interface/queries/read-organizational-authority-candidates"

type Selector = CompanyProcedureStep["approvers"][number]

type Props = Readonly<{
  authoritySubject: ProcedureAuthoritySubject
  selectors: ReadonlyArray<Selector>
  resolvedAt: string
}>

/** 段階の条件に合う人を、条件ごとの根拠と一緒に答える。判断から外す人は、まだ外していない。 */
export class ResolveCompanyProcedureApproverMatchesAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyArray<WorkflowApproverMatch> | Error> {
    const resolution = await new ReadOrganizationalAuthorityCandidates(this.c).execute({
      subjectEmployeeId: props.authoritySubject.employeeId,
      criteria: props.selectors.map((selector) => this.toCriterion(selector)),
      resolvedAt: props.resolvedAt,
      targetDepartmentCode: props.authoritySubject.departmentCode,
    })

    if (resolution instanceof Error) {
      return resolution
    }

    const matches: WorkflowApproverMatch[] = []

    for (const candidate of resolution.candidates) {
      const selector = props.selectors[candidate.qualification.criterionIndex]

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
              schema_version: 1,
              source: "lifecycle",
              as_of: resolution.snapshot.asOf,
              organization_revision: resolution.snapshot.organizationRevision,
              company_revision: resolution.snapshot.companyRevision,
            },
          },
        },
      })
    }

    return matches
  }

  private toCriterion(selector: Selector): ProcedureAuthorityCriterion {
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
}
