import type { Context } from "@open-base/core/lib/database/execution-context"
import { CreatePersonnelActionRequest } from "@open-base/core/company/personnel/application/create-personnel-action-request"
import { AuthorizePersonnelActionRequestAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/authorize-personnel-action-request.adapter"
import { FindCompletedPersonnelActionRequestAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/find-completed-personnel-action-request.adapter"
import { ReadPersonnelActionParticipantsAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/read-personnel-action-participants.adapter"
import { ValidatePersonnelActionRevisionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/validate-personnel-action-revision.adapter"
import { PersonnelActionRequestWorkflowAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-request-workflow.adapter"

/** 人事変更の申請に、Systemの手続きと同じ D1 バッチで保存する書き込みを組み合わせる。 */
export function openPersonnelActionRequestCreation(c: Context): CreatePersonnelActionRequest {
  return new CreatePersonnelActionRequest(c, {
    participants: new ReadPersonnelActionParticipantsAdapter(c),
    completedRequest: new FindCompletedPersonnelActionRequestAdapter(c),
    authority: new AuthorizePersonnelActionRequestAdapter(c),
    revision: new ValidatePersonnelActionRevisionAdapter(c),
    workflow: new PersonnelActionRequestWorkflowAdapter(c),
  })
}
