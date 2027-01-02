import { CompanyGovernanceDecisionPlanValue } from "@open-base/core/company/procedure/domain/values/company-governance-decision-plan.value"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanyGovernanceAuthorityResolution } from "@open-base/core/company/organization/domain/values/company-governance-authority-resolution.value"
import { CompanyGovernanceAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type { ResolvedDecisionTask } from "@open-base/core/approval/workflow/domain/values/resolved-decision-task.value"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"

type Command = Readonly<{
  resolution: CompanyGovernanceAuthorityResolution
  criterionIndex: number
  taskKey: string
  openedAt: Date
  dueAt: Date | null
}>

/** Companyの責務snapshotを、意味を失わないSystem判断Taskへ変換する。 */
export class CompanyGovernanceProcedureTaskAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(command: Command): Promise<ResolvedDecisionTask | CompanyGovernanceAuthorityError> {
    const plan = CompanyGovernanceDecisionPlanValue.create(command)

    if (plan === null) {
      return this.invalid()
    }

    const taskCandidates: ResolvedDecisionTask["candidates"][number][] = []

    for (const value of plan.evidence) {
      if (!AccountIdValue.isValid(value.accountId)) {
        return this.invalid()
      }

      const evidence = CanonicalSystemJsonValue.create(value)

      if (evidence instanceof Error) {
        return this.invalid()
      }

      const digest = await ProposalDigestValue.create(evidence)

      taskCandidates.push({
        accountId: value.accountId,
        source: "primary",
        evidenceContext: "company",
        evidenceKind: "governance-authority",
        evidenceId: `${command.resolution.snapshot.organizationRevision}:${command.criterionIndex}:${value.accountId}`,
        evidenceVersion: String(command.resolution.snapshot.organizationRevision),
        eligibilityDigest: digest.value,
        eligibleFrom: null,
        resolvedAt: command.openedAt,
      })
    }

    const excludedAccountIds = []

    for (const exclusion of command.resolution.exclusions) {
      if (!AccountIdValue.isValid(exclusion.accountId)) {
        return this.invalid()
      }

      excludedAccountIds.push(exclusion.accountId)
    }

    return {
      key: command.taskKey,
      ...plan.terms,
      openedAt: command.openedAt,
      dueAt: command.dueAt,
      candidates: taskCandidates,
      excludedAccountIds,
    }
  }

  private invalid(): CompanyGovernanceAuthorityError {
    return new CompanyGovernanceAuthorityError("governance_authority_task_invalid")
  }
}
