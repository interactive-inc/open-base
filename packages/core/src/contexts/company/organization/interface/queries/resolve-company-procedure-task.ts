import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemTaskApprovalTarget } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { CompanyProcedureApplicableStepsService } from "@open-base/core/company/organization/domain/services/company-procedure-applicable-steps.service"
import { ResolveCompanyGovernanceTaskAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/resolve-company-governance-task.adapter"
import { CompanyProcedureDueAtService } from "@open-base/core/company/organization/domain/services/company-procedure-due-at.service"
import { ResolveCompanyProcedureTaskSnapshotAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/resolve-company-procedure-task-snapshot.adapter"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import type { CompanyProcedureDecisionPolicy } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import type { ApplicationWorkflowStep } from "@open-base/core/company/organization/lib/company-procedure-workflow"
import type { StartSystemProcedureTask } from "@open-base/core/system/workflow/domain/services/decision-task.service"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

type CompanyProcedureApplicant = Readonly<{
  employeeId: EmployeeId
  employeeCode: string | null
  employmentStatus: string | null
  organizationUnitId: string | null
  organizationUnitCode: string | null
  organizationUnitName: string | null
  positionTitle: string | null
}>

type ResolvedCompanyProcedureTask = Readonly<{
  key: string
  name: string
  rejectionBehavior: "reject" | "return"
  allowDelegation: boolean
  task: StartSystemProcedureTask
  guards: ReadonlyArray<D1PreparedStatement>
}>
type ResolutionInput = Readonly<{
  approvalTask?: SystemTaskApprovalTarget
  policy: CompanyProcedureDecisionPolicy
  payload: unknown
  applicant: CompanyProcedureApplicant
  activatedAt: Date
  afterTaskKey: string | null
  authoritySubjectEmployeeId?: EmployeeId | null
  targetDepartmentCode?: string | null
  excludedEmployeeIds?: ReadonlySet<EmployeeId>
}>

export class ResolveCompanyProcedureTask {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** Company policyを評価し、Systemへ渡せるAccount候補とopaque資格証拠だけを返す。 */
  async resolveCompanyProcedureTask(
    input: ResolutionInput,
  ): Promise<ResolvedCompanyProcedureTask | null | Error> {
    if (input.policy.workflow === null) {
      return new Error("Company procedure requires an explicit authority workflow")
    }

    const steps = new CompanyProcedureApplicableStepsService().applicableWorkflowSteps({
      workflow: input.policy.workflow,
      payload: input.payload,
      applicant: input.applicant,
    })

    const previousIndex =
      input.afterTaskKey === null
        ? null
        : steps.findIndex((step) => step.key === input.afterTaskKey)

    if (previousIndex === -1) {
      return new Error("current Company procedure task is unknown")
    }

    const index = previousIndex === null ? 0 : previousIndex + 1

    if (index >= steps.length) {
      return null
    }

    const step = steps[index]

    if (step === undefined) {
      return null
    }

    return ResolveCompanyProcedureTask.resolveConfiguredTask(this.c, input, step)
  }

  private static async resolveConfiguredTask(
    c: Context,
    input: ResolutionInput,
    step: ApplicationWorkflowStep,
  ): Promise<ResolvedCompanyProcedureTask | Error> {
    const activatedAt = input.activatedAt.toISOString()

    if (step.governance_authority !== undefined) {
      const deadline = new CompanyProcedureDueAtService().dueAt(activatedAt, step.due_days)

      const governance = await new ResolveCompanyGovernanceTaskAdapter(c).resolve({
        step,
        approvalTask: input.approvalTask,
        payload: input.payload,
        subjectEmployeeId:
          input.authoritySubjectEmployeeId === undefined
            ? input.applicant.employeeId
            : input.authoritySubjectEmployeeId,
        excludedEmployeeIds: new Set([
          input.applicant.employeeId,
          ...(input.excludedEmployeeIds ?? []),
        ]),
        openedAt: input.activatedAt,
        dueAt: deadline === null ? null : new Date(deadline),
        resolvedAt: input.activatedAt,
      })

      if (governance instanceof Error) {
        return governance
      }

      return {
        key: step.key,
        name: step.name,
        rejectionBehavior: step.rejection_behavior,
        allowDelegation: governance.task.delegationPolicy === "allowed",
        ...governance,
      }
    }

    const employeeCodes = [...step.approvers, ...step.escalation_approvers].flatMap((selector) =>
      selector.type === "employee" ? [selector.employee_code] : [],
    )

    const before = await new CompanyAuthoritySnapshotGuard(c).execute({
      approvalTask: input.approvalTask,
      employeeCodes,
      accountIds: [],
    })

    if (before instanceof Error) {
      return before
    }

    const snapshot = await new ResolveCompanyProcedureTaskSnapshotAdapter(
      c,
    ).resolveWorkflowStepSnapshot({
      applicantEmployeeId:
        input.authoritySubjectEmployeeId === undefined
          ? input.applicant.employeeId
          : input.authoritySubjectEmployeeId,
      step,
      activatedAt,
      excludedEmployeeIds: new Set([
        input.applicant.employeeId,
        ...(input.excludedEmployeeIds ?? []),
      ]),
      targetDepartmentCode: input.targetDepartmentCode ?? null,
    })

    if (snapshot instanceof Error) {
      return snapshot
    }

    const after = await new CompanyAuthoritySnapshotGuard(c).execute({
      approvalTask: input.approvalTask,
      employeeCodes,
      accountIds: snapshot.candidates.map((candidate) => candidate.accountId),
    })

    if (after instanceof Error) {
      return after
    }

    const candidates: StartSystemProcedureTask["candidates"][number][] = []

    for (const candidate of snapshot.candidates) {
      const evidence = CanonicalSystemJsonValue.create(JSON.parse(candidate.selectorsJson))

      if (evidence instanceof Error) {
        return evidence
      }

      const digest = await ProposalDigestValue.create(evidence)

      if (digest instanceof Error) {
        return digest
      }

      candidates.push({
        accountId: candidate.accountId,
        source: candidate.source,
        evidenceContext: "company",
        evidenceKind: "organizational-authority",
        evidenceId: snapshot.resolutionId,
        evidenceVersion: candidate.resolvedAt,
        eligibilityDigest: digest.toString(),
        eligibleFrom: candidate.eligibleFrom === null ? null : new Date(candidate.eligibleFrom),
        resolvedAt: new Date(candidate.resolvedAt),
      })
    }

    return {
      key: step.key,
      name: step.name,
      rejectionBehavior: step.rejection_behavior,
      allowDelegation: step.allow_delegation,
      guards: [before, after],
      task: {
        key: step.key,
        requiredApprovals: snapshot.requiredApprovals,
        openedAt: new Date(snapshot.activatedAt),
        dueAt: snapshot.dueAt === null ? null : new Date(snapshot.dueAt),
        candidates,
        excludedAccountIds: [],
      },
    }
  }
}
