import { repositoryFake } from "@open-base/core/lib/database/context.test-support"
import { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { type PrivacyRequestValue } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import type { PrivacyVerificationState } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"
import type { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"

type PrivacyRequestState = Readonly<{
  request: Readonly<PrivacyRequestValue>
  revision: number
  recordedAt: string
  actorAccountId: string
  verification: PrivacyVerificationState
}>

export const authorId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"

/** 請求の最新の状態。既定は請求者の本人確認を済ませたもの。 */
export function stateOf(
  request: Readonly<PrivacyRequestValue>,
  extra: Partial<Omit<PrivacyRequestState, "request">> = {},
): PrivacyRequestState {
  return {
    request,
    revision: request.expected_revision + 1,
    recordedAt: "2027-04-09T12:00:00.000Z",
    actorAccountId: authorId,
    verification: { requester: "verified", agent: null },
    ...extra,
  }
}

/** 対応の記録の保存先の型付きの偽物。保存した記録を残す。 */
export function actionStoreOf(state: PrivacyRequestState | null) {
  const saved: PrivacyActionEntity[] = []
  const store = {
    requestsRepository: repositoryFake(PrivacyRequestRepository, {
      readState: async () => state,
    }),
    actionsRepository: repositoryFake(PrivacyActionRepository, {
      load: async () => ({ replay: null, existing: null }),
      save: async (action: PrivacyActionEntity) => {
        saved.push(action)
        return { id: action.id, revision: 1 }
      },
    }),
  }
  return { store, saved }
}
