import { repositoryFake, fakeWriteEffect } from "@open-base/core/lib/database/context.test-support"
import { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { type PrivacyRequestChange } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import type { PrivacyVerificationState } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"
import type { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"

type PrivacyRequestState = Readonly<{
  request: PrivacyRequestChange
  revision: number
  recordedAt: string
  actorAccountId: string
  verification: PrivacyVerificationState
}>

/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
export const guardOf = (name: string) => fakeWriteEffect({ name })

export const authorId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"

/** 請求の最新の状態。既定は請求者の本人確認を済ませたもの。 */
export function stateOf(
  request: PrivacyRequestChange,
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

/** 対応の記録の保存先の型付きの偽物。保存した記録と並べた文を残す。 */
export function actionStoreOf(state: PrivacyRequestState | null) {
  const saved: Array<{ action: PrivacyActionEntity; references: readonly object[] }> = []
  const store = {
    requestsRepository: repositoryFake(PrivacyRequestRepository, {
      readState: async () => state,
      requireRevision: (_id: string, revision: number) => guardOf(`revision:${revision}`),
    }),
    actionsRepository: repositoryFake(PrivacyActionRepository, {
      load: async () => ({ replay: null, existing: null }),
      save: async (action: PrivacyActionEntity, _key: string, references: readonly object[]) => {
        saved.push({ action, references })
        return { id: action.id, revision: 1 }
      },
    }),
  }
  return { store, saved }
}
