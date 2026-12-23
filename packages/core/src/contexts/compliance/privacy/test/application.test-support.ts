import { repositoryFake } from "@open-base/core/lib/database/context.test-support"
import { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import {
  type requestOf,
  savedRequestOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"
import type { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"

type PrivacyRequestState = NonNullable<Awaited<ReturnType<PrivacyRequestRepository["readState"]>>>

export const authorId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"

/** 請求の最新の状態。既定は請求者の本人確認を済ませたもの。 */
export function stateOf(
  fields: ReturnType<typeof requestOf>,
  extra: Partial<Omit<PrivacyRequestState, "request">> = {},
): PrivacyRequestState {
  const request = savedRequestOf(fields)

  return {
    request,
    revision: request.revision,
    recordedAt: "2027-04-09T12:00:00.000Z",
    actorAccountId: authorId,
    verification: { requester: "verified", agent: null },
    ...extra,
  }
}

/** 対応の記録の保存先の型付きの偽物。保存した記録を残す。 */
export function actionStoreOf(state: PrivacyRequestState | null) {
  const saved: (Pick<PrivacyActionEntity, "requestId" | "action"> & { requestRevision: number })[] =
    []
  const store = {
    requestsRepository: repositoryFake(PrivacyRequestRepository, {
      readState: async () => state,
    }),
    actionsRepository: repositoryFake(PrivacyActionRepository, {
      load: async () => ({ replay: null, existing: null }),
      save: async (action: PrivacyActionEntity, _key: string, requestRevision: number) => {
        saved.push({ requestId: action.requestId, action: action.action, requestRevision })
        return { id: action.id, revision: 1 }
      },
    }),
  }
  return { store, saved }
}
