import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { CompanyProcedureDueAtService } from "@open-base/core/company/procedure/domain/services/company-procedure-due-at.service"
import { StepAuthoritySubjectService } from "@open-base/core/company/procedure/domain/services/step-authority-subject.service"
import type { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import type { CompanyProcedureStep } from "@open-base/core/company/procedure/domain/values/company-procedure-step.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import { ResolveCompanyGovernanceTaskAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-governance-task.adapter"
import { ResolveCompanyProcedureTaskSnapshotAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-procedure-task-snapshot.adapter"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import type { CompanyEmployeeDirectoryEntry } from "@open-base/core/company/workforce/domain/values/employee-directory-entry.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { SystemAccountDirectory } from "@open-base/core/access/identity/interface/queries/system-account-directory"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"
import type { ResolvedDecisionTask } from "@open-base/core/approval/workflow/domain/values/resolved-decision-task.value"

type Props = Readonly<{
  policy: CompanyProcedureDecisionValue
  payload: unknown
  applicant: CompanyEmployeeDirectoryEntry
  /** null なら申請者。 */
  authoritySubject: ProcedureAuthoritySubject | null
  /** ここまでの段階で判断した人と、その人に判断を委ねた人。 */
  priorDeciderIds: ReadonlyArray<EmployeeId>
  /** この段階の次を開く。最初の段階を開くときは null。 */
  afterTaskKey: string | null
  openedAt: Date
}>

type Resolution = Readonly<{
  task: ResolvedDecisionTask
  /** 資格を確かめた後に会社が変わっていれば、保存を止める文。 */
  guards: ReadonlyArray<D1PreparedStatement>
}>

/** 申請が次に通る段階と、そこで判断できる人を、今の会社から決める。通る段階が残っていなければ null を返す。 */
export class ResolveCompanyProcedureTaskAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Resolution | null | Error> {
    const steps = props.policy.applicableSteps({
      payload: props.payload,
      applicant: {
        employeeId: props.applicant.id,
        employeeCode: props.applicant.employeeCode,
        employmentStatus: props.applicant.employment?.status ?? null,
        organizationUnitId: props.applicant.primaryAssignment?.organizationUnitId ?? null,
        organizationUnitCode: props.applicant.primaryAssignment?.organizationUnitCode ?? null,
        organizationUnitName: props.applicant.primaryAssignment?.organizationUnitName ?? null,
        positionTitle: props.applicant.primaryAssignment?.positionTitle ?? null,
      },
    })

    if (steps instanceof Error) {
      return steps
    }

    const index = steps.findIndex((step) => step.key === props.afterTaskKey)

    if (props.afterTaskKey !== null && index === -1) {
      return new Error("current Company procedure task is unknown")
    }

    const step = steps[index + 1]

    if (step === undefined) {
      return null
    }

    const authoritySubject = new StepAuthoritySubjectService().resolve({
      step,
      applicantId: props.applicant.id,
      authoritySubject: props.authoritySubject,
      priorDeciderIds: props.priorDeciderIds,
    })

    const resolved =
      step.governance_authority === undefined
        ? await this.resolveApprovers(props, step, authoritySubject)
        : await this.resolveGovernance(props, step, authoritySubject)

    if (resolved instanceof Error) {
      return resolved
    }

    const excludedAccountIds = await this.findAccountIds(
      props,
      authoritySubject.excludedEmployeeIds,
    )

    return excludedAccountIds instanceof Error
      ? excludedAccountIds
      : {
          ...resolved,
          task: {
            ...resolved.task,
            excludedAccountIds: [...resolved.task.excludedAccountIds, ...excludedAccountIds],
          },
        }
  }

  /** 会社の責任の割当で判断する段階。 */
  private resolveGovernance(
    props: Props,
    step: CompanyProcedureStep,
    authoritySubject: ProcedureAuthoritySubject,
  ): Promise<Resolution | Error> {
    const dueAt = new CompanyProcedureDueAtService().dueAt(
      props.openedAt.toISOString(),
      step.due_days,
    )

    return new ResolveCompanyGovernanceTaskAdapter(this.c).resolve({
      step,
      payload: props.payload,
      subjectEmployeeId: authoritySubject.employeeId,
      excludedEmployeeIds: authoritySubject.excludedEmployeeIds,
      openedAt: props.openedAt,
      dueAt: dueAt === null ? null : new Date(dueAt),
      resolvedAt: props.openedAt,
    })
  }

  /** 名指し、上長、役割で判断する段階。 */
  private async resolveApprovers(
    props: Props,
    step: CompanyProcedureStep,
    authoritySubject: ProcedureAuthoritySubject,
  ): Promise<Resolution | Error> {
    const before = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      employeeCodes: props.policy.employeeCodes,
      accountIds: [],
    })

    if (before instanceof Error) {
      return before
    }

    const snapshot = await new ResolveCompanyProcedureTaskSnapshotAdapter(this.c).execute({
      step,
      authoritySubject,
      openedAt: props.openedAt.toISOString(),
    })

    if (snapshot instanceof Error) {
      return snapshot
    }

    const after = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      employeeCodes: props.policy.employeeCodes,
      accountIds: snapshot.candidates.map((candidate) => candidate.accountId),
    })

    if (after instanceof Error) {
      return after
    }

    const candidates: ResolvedDecisionTask["candidates"][number][] = []

    for (const candidate of snapshot.candidates) {
      const evidence = CanonicalSystemJsonValue.create(JSON.parse(candidate.selectorsJson))

      if (evidence instanceof Error) {
        return evidence
      }

      const digest = await ProposalDigestValue.create(evidence)

      candidates.push({
        accountId: candidate.accountId,
        source: candidate.source,
        evidenceContext: "company",
        evidenceKind: "organizational-authority",
        evidenceId: snapshot.resolutionId,
        evidenceVersion: candidate.resolvedAt,
        eligibilityDigest: digest.value,
        eligibleFrom: candidate.eligibleFrom === null ? null : new Date(candidate.eligibleFrom),
        resolvedAt: new Date(candidate.resolvedAt),
      })
    }

    return {
      guards: [before, after],
      task: {
        key: step.key,
        requiredApprovals: snapshot.requiredApprovals,
        delegationPolicy: step.allow_delegation ? "allowed" : "forbidden",
        openedAt: props.openedAt,
        dueAt: snapshot.dueAt === null ? null : new Date(snapshot.dueAt),
        candidates,
        excludedAccountIds: [],
      },
    }
  }

  /** 外す人のアカウント。段階にも残し、代わりに判断しようとしたときも、Systemが断れるようにする。 */
  private async findAccountIds(
    props: Props,
    employeeIds: ReadonlySet<EmployeeId>,
  ): Promise<ReadonlyArray<AccountIdValue["value"]> | Error> {
    const links = await new ReadCompanyAccountEmployeeLinks({
      env: this.c.env,
      var: { ...this.c.var, now: () => props.openedAt },
    }).findMany({ employeeIds: [...employeeIds] })

    if (links instanceof Error) {
      return links
    }

    const accounts = await new SystemAccountDirectory(this.c).findMany(
      links.map((link) => new AccountIdValue({ value: link.accountId }).value),
    )

    return accounts instanceof Error ? accounts : accounts.map((account) => account.id)
  }
}
