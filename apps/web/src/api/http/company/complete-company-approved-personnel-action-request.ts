import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import { RevalidatePersonnelActionExecutionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/revalidate-personnel-action-execution.adapter"
import { FindPersonnelActionRequest } from "@open-base/core/company/personnel/interface/queries/find-personnel-action-request"
import { CompleteApprovedPersonnelActionRequest } from "@open-base/core/company/personnel/application/complete-approved-personnel-action-request"

type Props = Readonly<{
  applicationId: number
  session: CompanyPersonnelSession
  completedAt: Date
}>

/** 承認済みの人事発令申請を読み、会社の雇用事実として確定する公開境界。 */
export async function completeCompanyApprovedPersonnelActionRequest(c: Context, props: Props) {
  const request = await new FindPersonnelActionRequest(c).execute({
    session: props.session,
    applicationId: props.applicationId,
  })
  if (request instanceof CompanyOperationError) {
    return request
  }
  const accountId = await new RequireActiveAccount(c).execute({
    accountId: props.session.accountId,
  })
  if (accountId instanceof Error) {
    return new CompanyUnexpectedError("実行者のSystemアカウントを解決できません", {
      cause: accountId,
    })
  }
  return new CompleteApprovedPersonnelActionRequest(c, {
    actions: new PersonnelActionAdapter(c),
    execution: new RevalidatePersonnelActionExecutionAdapter(c),
    completion: new PersonnelActionCompletionAdapter(c),
    persistence: new PersonnelActionPersistenceAdapter(c),
  }).execute({
    request,
    session: props.session,
    accountId,
    completedAt: props.completedAt,
  })
}
