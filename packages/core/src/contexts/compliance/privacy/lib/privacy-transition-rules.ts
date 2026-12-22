import { type PrivacyRequestStatus } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"

/** 終えた状態。終えた請求には版を足さない。 */
const PRIVACY_FINAL_STATUSES: ReadonlyArray<PrivacyRequestStatus> = [
  "responded",
  "partially_responded",
  "refused",
  "withdrawn",
]

/** 請求に応じて本人に答える状態。本人確認を済ませてからでないと進めない。 */
const PRIVACY_RESPONDING_STATUSES: ReadonlyArray<PrivacyRequestStatus> = [
  "responded",
  "partially_responded",
]

/**
 * 状態から進める先。本人確認の結果によらず拒否と取り下げはできる。対応済みと一部の対応は対応中からだけ進める。
 */
const NEXT: Readonly<Record<PrivacyRequestStatus, ReadonlyArray<PrivacyRequestStatus>>> = {
  received: ["verifying", "in_progress", "refused", "withdrawn"],
  verifying: ["in_progress", "refused", "withdrawn"],
  in_progress: ["responded", "partially_responded", "refused", "withdrawn"],
  responded: [],
  partially_responded: [],
  refused: [],
  withdrawn: [],
}

/** 終えた請求か。 */
function isPrivacyRequestFinal(status: PrivacyRequestStatus) {
  return PRIVACY_FINAL_STATUSES.includes(status)
}

/** 前の状態から次の状態へ進めるか。終えていなければ同じ状態のまま範囲や期限を変える版も足せる。 */
function canTransitionPrivacyRequest(from: PrivacyRequestStatus, to: PrivacyRequestStatus) {
  if (from === to) {
    return !isPrivacyRequestFinal(from)
  }
  return NEXT[from].includes(to)
}
export const privacyTransitionRules = Object.freeze({
  PRIVACY_FINAL_STATUSES,
  PRIVACY_RESPONDING_STATUSES,
  isPrivacyRequestFinal,
  canTransitionPrivacyRequest,
})
