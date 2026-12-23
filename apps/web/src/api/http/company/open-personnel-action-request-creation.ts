import type { Context } from "@open-base/core/lib/database/execution-context"
import { CreatePersonnelActionRequest } from "@open-base/core/company/personnel/application/create-personnel-action-request"
import { PersonnelActionRequestWorkflowAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-request-workflow.adapter"

/** 人事変更の申請に、Systemの手続きと同じ D1 バッチで保存する書き込みを組み合わせる。 */
export function openPersonnelActionRequestCreation(c: Context): CreatePersonnelActionRequest {
  return new CreatePersonnelActionRequest(c, {
    workflow: new PersonnelActionRequestWorkflowAdapter(c),
  })
}
