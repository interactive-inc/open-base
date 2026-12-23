import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import { RevalidatePersonnelActionExecutionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/revalidate-personnel-action-execution.adapter"
import { FindPersonnelActionRequest } from "@open-base/core/company/personnel/interface/queries/find-personnel-action-request"
import { CompleteApprovedPersonnelActionRequest } from "@open-base/core/company/personnel/application/complete-approved-personnel-action-request"

/** 承認済みの人事発令申請を会社の雇用事実として確定する公開境界。 */
export function completeCompanyApprovedPersonnelActionRequest(
  c: ConstructorParameters<typeof CompleteApprovedPersonnelActionRequest>[0],
  ...input: Parameters<CompleteApprovedPersonnelActionRequest["execute"]>
): ReturnType<CompleteApprovedPersonnelActionRequest["execute"]> {
  return new CompleteApprovedPersonnelActionRequest(c, {
    requests: new FindPersonnelActionRequest(c),
    execution: new RevalidatePersonnelActionExecutionAdapter(c),
    completion: new PersonnelActionCompletionAdapter(c),
    accounts: new RequireActiveAccount(c),
    persistence: new PersonnelActionPersistenceAdapter(c),
  }).execute(...input)
}
