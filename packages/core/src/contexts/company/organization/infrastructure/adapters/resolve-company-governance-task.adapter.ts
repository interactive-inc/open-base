import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { CompanyDecisionParticipantsAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-decision-participants.adapter"
import { CompanyDecisionHumanAccountsAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-decision-human-accounts.adapter"
import type { CompanyGovernanceScope } from "@open-base/core/company/organization/domain/values/company-governance-scope.value"
import type { CompanyProcedureStep } from "@open-base/core/company/organization/domain/values/company-procedure-step.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { CompanyGovernanceAuthorityResolutionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-governance-authority-resolution.adapter"
import { CompanyGovernanceProcedureTaskAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-governance-procedure-task.adapter"
import type { ResolvedDecisionTask } from "@open-base/core/system/workflow/domain/values/resolved-decision-task.value"

type Input = Readonly<{
  approvalTask?: Readonly<{ caseId: string; taskKey: string; round: number }>
  step: CompanyProcedureStep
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
        task: ResolvedDecisionTask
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
        !input.excludedEmployeeIds.has(
          WorkforceIdValue.restoreOpaque("employee", candidate.employeeId),
        ),
    )

    const after = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      approvalTask: input.approvalTask,
      employeeCodes: [],
      accountIds: candidates.map(
        (candidate) => new AccountIdValue({ value: candidate.accountId }).value,
      ),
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
