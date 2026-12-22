import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import type { SystemTaskApprovalTarget } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { CompanyDecisionParticipantsAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-decision-participants.adapter"
import { CompanyDecisionHumanAccountsAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-decision-human-accounts.adapter"
import type { ApplicationWorkflowStep } from "@open-base/core/company/organization/lib/company-procedure-workflow"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { CompanyGovernanceScope } from "@open-base/core/company/organization/domain/services/company-governance-authority.service"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { CompanyGovernanceAuthorityResolutionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-governance-authority-resolution.adapter"
import { CompanyGovernanceProcedureTaskAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-governance-procedure-task.adapter"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { StartSystemProcedureTask } from "@open-base/core/system/workflow/domain/services/decision-task.service"

type Input = Readonly<{
  approvalTask?: SystemTaskApprovalTarget
  step: ApplicationWorkflowStep
  payload: unknown
  subjectEmployeeId: EmployeeId | null
  excludedEmployeeIds: ReadonlySet<EmployeeId>
  openedAt: Date
  dueAt: Date | null
  resolvedAt: Date
}>

/** 公開Companyの資格を、業務台帳との対応と人のAccountを検査してTaskへ接続する。 */
export class ResolveCompanyGovernanceTaskAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async resolve(input: Input): Promise<
    | Readonly<{
        task: StartSystemProcedureTask
        guards: ReadonlyArray<D1PreparedStatement>
      }>
    | Error
  > {
    const authority = input.step.governance_authority

    if (authority === undefined) {
      return new Error("Company governance authority is missing")
    }

    const scope = this.scope(input)

    if (scope instanceof Error) {
      return scope
    }

    const asOf = new ResolveCompanyBusinessDateService().resolve({
      now: input.resolvedAt.toISOString(),
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (asOf instanceof Error) {
      return asOf
    }

    const before = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      approvalTask: input.approvalTask,
      employeeCodes: [],
      accountIds: [],
    })

    if (before instanceof Error) {
      return before
    }

    const resolved = await new CompanyGovernanceAuthorityResolutionAdapter(this.c).resolve(
      {
        repository: new ReadCompanyResources(this.c),
        readActiveAccountIds: (accountIds) =>
          new CompanyDecisionHumanAccountsAdapter(this.c).findMany(accountIds, input.resolvedAt),
      },
      {
        organizationId: authority.organization_id,
        asOf: CalendarDateValue.restore(asOf),
        subjectEmployeeId: input.subjectEmployeeId,
        criteria: [{ responsibilityCode: authority.responsibility_code, scope }],
      },
    )

    if (resolved.kind === "invalid") {
      return resolved.error
    }

    if (resolved.kind === "unavailable") {
      return new Error("Company governance authority is unavailable", { cause: resolved.cause })
    }

    const candidates = resolved.resolution.candidates.filter(
      (candidate) =>
        !input.excludedEmployeeIds.has(restoreOpaqueWorkforceId("employee", candidate.employeeId)),
    )

    const after = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      approvalTask: input.approvalTask,
      employeeCodes: [],
      accountIds: candidates.map((candidate) => zAccountId.parse(candidate.accountId)),
    })

    if (after instanceof Error) {
      return after
    }

    const participants = await new CompanyDecisionParticipantsAdapter(this.c).validate({
      candidates,
      asOf: CalendarDateValue.restore(asOf),
      resolvedAt: input.resolvedAt,
    })

    if (participants instanceof Error) {
      return participants
    }

    const task = await new CompanyGovernanceProcedureTaskAdapter(this.c).prepare({
      resolution: { ...resolved.resolution, candidates },
      criterionIndex: 0,
      taskKey: input.step.key,
      openedAt: input.openedAt,
      dueAt: input.dueAt,
    })

    if (task instanceof Error) {
      return task
    }

    if (input.step.rejection_behavior === "return" && task.returnPolicy === "forbidden") {
      return new Error("Company collective decisions cannot be returned")
    }

    return {
      task: {
        ...task,
        delegationPolicy: input.step.allow_delegation ? task.delegationPolicy : "forbidden",
        candidates: task.candidates.map((candidate) => ({
          ...candidate,
          resolvedAt: input.resolvedAt,
        })),
      },
      guards: [before, after],
    }
  }

  private scope(input: Input): CompanyGovernanceScope | null | Error {
    const scope = input.step.governance_authority?.scope

    if (scope === undefined) {
      return new Error("Company governance scope is missing")
    }

    if (scope === null) {
      return null
    }

    if (scope.scope_type === "region") {
      return { scopeType: "region", regionCode: scope.region_code }
    }

    if (scope.scope_type !== "amount") {
      return { scopeType: scope.scope_type, scopeId: scope.scope_id }
    }

    if (
      typeof input.payload !== "object" ||
      input.payload === null ||
      Array.isArray(input.payload) ||
      !Object.hasOwn(input.payload, scope.amount_field)
    ) {
      return new Error("approval amount is missing")
    }

    const amount: unknown = Reflect.get(input.payload, scope.amount_field)

    if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
      return new Error("approval amount is invalid")
    }

    return { scopeType: "amount", currencyCode: scope.currency_code, amount }
  }
}
