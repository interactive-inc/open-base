/** 本人確認の最後の結果。記録が無ければ null。 */
export type PrivacyVerificationState = Readonly<{
  requester: "verified" | "failed" | null
  agent: "verified" | "failed" | null
}>

export class IsIdentityVerifiedService {
  /**
   * 本人確認を済ませたか。請求者の最後の確認が確認済みで、代理人がいれば代理人の最後の確認も確認済みのときに限る。
   * 確認に失敗した後に確認し直せば、最後の結果を使う。
   */
  isIdentityVerified(state: PrivacyVerificationState, hasAgent: boolean) {
    return state.requester === "verified" && (!hasAgent || state.agent === "verified")
  }
}
