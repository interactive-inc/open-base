import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-persistence.adapter"
import { ResolveActiveSystemAccountId } from "@open-base/core/company/profile/interface/operations/resolve-active-system-account-id"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-completion.adapter"
import { RevalidatePersonnelActionExecutionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/revalidate-personnel-action-execution.adapter"
import { FindPersonnelActionRequestAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/find-personnel-action-request.adapter"
import { CompleteApprovedPersonnelActionRequest } from "@open-base/core/company/personnel/application/employee-lifecycle/procedure/complete-approved-personnel-action-request"

/** 承認済みの人事発令申請を会社の雇用事実として確定する公開境界。 */
export function completeCompanyApprovedPersonnelActionRequest(
  c: ConstructorParameters<typeof CompleteApprovedPersonnelActionRequest>[0],
  ...input: Parameters<CompleteApprovedPersonnelActionRequest<D1PreparedStatement>["execute"]>
): ReturnType<CompleteApprovedPersonnelActionRequest<D1PreparedStatement>["execute"]> {
  return new CompleteApprovedPersonnelActionRequest(c, {
    requests: new FindPersonnelActionRequestAdapter(c),
    execution: new RevalidatePersonnelActionExecutionAdapter(c),
    completion: new PersonnelActionCompletionAdapter(c),
    accounts: new ResolveActiveSystemAccountId(c),
    persistence: new PersonnelActionPersistenceAdapter(c),
  }).execute(...input)
}
