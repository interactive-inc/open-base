import type { PrivacyRequestCommand } from "@open-base/core/compliance/privacy/domain/privacy-command"
import type { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import type { PrivacyRequestState } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"

/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
export const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

export const authorId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"

/** 請求の最新の状態。既定は請求者の本人確認を済ませたもの。 */
export function stateOf(
  request: PrivacyRequestCommand,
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
  const saved: Array<{ action: PrivacyActionEntity; references: readonly D1PreparedStatement[] }> =
    []
  const store: Readonly<{
    requests: Pick<PrivacyRequestRepository, "readState" | "requireRevision">
    actions: Pick<PrivacyActionRepository, "load" | "save">
  }> = {
    requests: {
      readState: async () => state,
      requireRevision: (_id, revision) => guardOf(`revision:${revision}`),
    },
    actions: {
      load: async () => ({ replay: null, existing: null }),
      save: async (action, _key, references) => {
        saved.push({ action, references })
        return { id: action.snapshot.id, revision: 1 }
      },
    },
  }
  return { store, saved }
}
