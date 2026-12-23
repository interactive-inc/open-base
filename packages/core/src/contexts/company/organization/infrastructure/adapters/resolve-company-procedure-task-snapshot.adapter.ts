import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConsolidateCompanyProcedureCandidatesService } from "@open-base/core/company/organization/domain/services/consolidate-company-procedure-candidates.service"
import type { CompanyProcedureStep } from "@open-base/core/company/organization/domain/values/company-procedure-step.value"
import type { WorkflowApproverMatch } from "@open-base/core/company/organization/domain/values/company-procedure-approver.value"
import type { WorkflowStepCandidateSnapshot } from "@open-base/core/company/organization/domain/values/workflow-step-candidate-snapshot.value"
import { CompanyProcedureDueAtService } from "@open-base/core/company/organization/domain/services/company-procedure-due-at.service"
import { ResolveCompanyProcedureApproverMatchesAdapter } from "@open-base/core/company/organization/infrastructure/adapters/resolve-company-procedure-approver-matches.adapter"
import { UnresolvableWorkflowStepError } from "@open-base/core/company/organization/domain/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

function requiredApprovalsForStep(step: CompanyProcedureStep, candidateCount: number): number {
  if (step.approval_mode === "all") {
    return candidateCount
  }
  if (step.approval_mode === "minimum") {
    return step.minimum_approvals ?? 1
  }
  return 1
}

function candidateRows(props: {
  matches: ReadonlyArray<WorkflowApproverMatch>
  source: "primary" | "escalation"
  eligibleFrom: string | null
  resolvedAt: string
}): ReadonlyArray<WorkflowStepCandidateSnapshot> {
  const candidatesByEmployee = new Map<
    EmployeeId,
    Map<WorkflowApproverMatch["accountId"], Array<WorkflowApproverMatch["provenance"]>>
  >()

  for (const match of props.matches) {
    const candidatesByAccount = candidatesByEmployee.get(match.employeeId) ?? new Map()
    const provenance = candidatesByAccount.get(match.accountId) ?? []
    provenance.push(match.provenance)
    candidatesByAccount.set(match.accountId, provenance)
    candidatesByEmployee.set(match.employeeId, candidatesByAccount)
  }

  return [...candidatesByEmployee.entries()].flatMap((employee) =>
    [...employee[1].entries()].map((entry) => ({
      employeeId: employee[0],
      accountId: entry[0],
      source: props.source,
      selectorsJson: JSON.stringify(entry[1]),
      eligibleFrom: props.eligibleFrom,
      resolvedAt: props.resolvedAt,
    })),
  )
}

type WorkflowStepSnapshotDraft = Readonly<{
  requiredApprovals: number
  activatedAt: string
  dueAt: string | null
  escalatedAt: string | null
  resolutionReason: "activation" | "initialization" | "manual_repair"
  resolutionId: string
  candidates: ReadonlyArray<WorkflowStepCandidateSnapshot>
}>

type ResolutionInput = {
  applicantEmployeeId: EmployeeId | null
  step: CompanyProcedureStep
  activatedAt: string
  resolvedAt?: string
  resolutionReason?: "activation" | "initialization"
  excludedEmployeeIds?: ReadonlySet<EmployeeId>
  targetDepartmentCode?: string | null
}

export class ResolveCompanyProcedureTaskSnapshotAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async resolveWorkflowStepSnapshot(
    input: ResolutionInput,
  ): Promise<WorkflowStepSnapshotDraft | Error> {
    const stepDueAt = new CompanyProcedureDueAtService().dueAt(
      input.activatedAt,
      input.step.due_days,
    )

    const resolvedAt = input.resolvedAt ?? input.activatedAt
    const escalationOffset = input.step.approvers.length
    const includesEscalation = stepDueAt !== null && input.step.escalation_approvers.length > 0

    const matches = await new ResolveCompanyProcedureApproverMatchesAdapter(
      this.c,
    ).resolveWorkflowApproverMatches({
      applicantEmployeeId: input.applicantEmployeeId,
      selectors: includesEscalation
        ? [...input.step.approvers, ...input.step.escalation_approvers]
        : input.step.approvers,
      resolvedAt,
      targetDepartmentCode: input.targetDepartmentCode,
    })

    if (matches instanceof Error) {
      return matches
    }

    const primaryMatches = matches.filter(
      (match) => match.provenance.selector_index < escalationOffset,
    )

    const escalationMatches = matches
      .filter((match) => match.provenance.selector_index >= escalationOffset)
      .map((match) => ({
        ...match,
        provenance: {
          ...match.provenance,
          selector_index: match.provenance.selector_index - escalationOffset,
        },
      }))

    const primaryCandidates = new ConsolidateCompanyProcedureCandidatesService().consolidate(
      candidateRows({
        matches: primaryMatches,
        source: "primary",
        eligibleFrom: null,
        resolvedAt,
      }).filter((candidate) => input.excludedEmployeeIds?.has(candidate.employeeId) !== true),
    )

    const primaryEmployeeIds = [
      ...new Set(primaryCandidates.map((candidate) => candidate.employeeId)),
    ]

    const requiredApprovals = requiredApprovalsForStep(input.step, primaryEmployeeIds.length)

    if (primaryEmployeeIds.length === 0 || requiredApprovals > primaryEmployeeIds.length) {
      return new UnresolvableWorkflowStepError(input.step.key)
    }

    const candidates = new ConsolidateCompanyProcedureCandidatesService().consolidate([
      ...primaryCandidates,
      ...candidateRows({
        matches: escalationMatches,
        source: "escalation",
        eligibleFrom: stepDueAt,
        resolvedAt,
      }).filter((candidate) => input.excludedEmployeeIds?.has(candidate.employeeId) !== true),
    ])

    return {
      requiredApprovals,
      activatedAt: input.activatedAt,
      dueAt: stepDueAt,
      escalatedAt: null,
      resolutionReason: input.resolutionReason ?? "activation",
      resolutionId: this.c.var.uuid(),
      candidates,
    }
  }
}
