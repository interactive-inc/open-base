import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { RecordRetirementDecisionContext } from "@open-base/core/system/record/interface/ports/record-retirement-decision-context"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { CompanyDecisionHumanAccountsAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-decision-human-accounts.adapter"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/organization/interface/queries/revalidate-company-procedure-authority"

type Props = Parameters<RecordRetirementDecisionContext["prepareReplay"]>[0]

/** 保存済み判断の主体・代表者・委任と会社資格を現在時点で検査する。新しい判断は生成しない。 */
export class AuthorizeCompanyRecordReplay {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const at = props.at

    if (!Number.isSafeInteger(at.getTime())) {
      return new CompanyForbiddenError("判断の再送時点を確認できません")
    }

    const proposal = props.proposal
    const original = props.attestation
    const policy = CompanyProcedureDecisionValue.parse(JSON.parse(proposal.decisionPolicyJson))

    if (policy instanceof Error) {
      return policy
    }

    const step = policy.workflow?.steps.find((step) => step.key === original.taskKey)

    if (step === undefined) {
      return new CompanyForbiddenError("判断規程がありません")
    }

    const query = new OpenSystemProposals(this.c).withVisibility({})
    const tasks = await query.listTasks(proposal.caseId)

    if (tasks instanceof Error) {
      return tasks
    }

    const task = tasks.find(
      (task) => task.key === original.taskKey && task.round === original.round,
    )

    if (task === undefined) {
      return new CompanyForbiddenError("判断段階がありません")
    }

    const accounts = [...new Set([original.actorAccountId, original.representedAccountId])]

    const guard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      accountIds: [...accounts, proposal.createdByAccountId],
      employeeCodes: [...step.approvers, ...step.escalation_approvers].flatMap((selector) =>
        selector.type === "employee" ? [selector.employee_code] : [],
      ),
    })

    if (guard instanceof Error) {
      return guard
    }

    const humans = await new CompanyDecisionHumanAccountsAdapter(this.c).findMany(accounts, at)

    if (humans instanceof Error) {
      return humans
    }

    if (accounts.some((account) => !humans.has(account))) {
      return new CompanyForbiddenError("現在の判断主体を確認できません")
    }

    const people = await new OpenCompanyEmployeeDirectory({
      env: this.c.env,
      var: { ...this.c.var, now: () => at },
    }).findForAccountIds(accounts)

    if (people instanceof Error) {
      return people
    }

    if (
      accounts.some(
        (accountId) =>
          people.find((person) => person.accountId === accountId)?.employee?.employment?.status !==
          "ACTIVE",
      )
    ) {
      return new CompanyForbiddenError("現在の在籍資格を確認できません")
    }

    const candidates = await query.listTaskCandidateAccountIds({
      caseId: proposal.caseId,
      taskKey: task.key,
      round: task.round,
      at,
    })

    if (candidates instanceof Error) {
      return candidates
    }

    if (!candidates.includes(original.representedAccountId)) {
      return new CompanyForbiddenError("判断候補が一致しません")
    }

    if (original.delegationId === null) {
      if (original.actorAccountId !== original.representedAccountId) {
        return new CompanyForbiddenError("判断主体が一致しません")
      }
    } else {
      if (!step.allow_delegation || task.delegationPolicy === "forbidden") {
        return new CompanyForbiddenError("委任が許可されていません")
      }

      const delegation = await query.findDelegation({
        caseId: proposal.caseId,
        taskKey: task.key,
        round: task.round,
        actorAccountId: original.actorAccountId,
        candidateAccountIds: [original.representedAccountId],
        delegationId: original.delegationId,
        at,
      })

      if (delegation instanceof Error) {
        return delegation
      }

      if (delegation === null || delegation.id !== original.delegationId) {
        return new CompanyForbiddenError("元の委任資格がありません")
      }
    }

    const qualified = await new RevalidateCompanyProcedureAuthority(this.c).revalidate({
      step,
      task,
      payload: JSON.parse(proposal.bodyJson),
      representedAccountId: original.representedAccountId,
      subjectEmployeeId: null,
      targetDepartmentCode: null,
      excludedEmployeeIds: new Set(),
      dueAt: task.dueAt,
      decidedAt: at,
    })

    if (qualified !== true) {
      return new CompanyForbiddenError("現在の会社上の判断資格がありません")
    }

    return { guards: [guard] }
  }
}
