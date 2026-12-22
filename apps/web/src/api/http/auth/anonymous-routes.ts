/**
 * 送った人を特定しないために、セッションも資格情報も結び付けずに受け付けるAPIの経路（`/api` を除いた形）。
 * 合成の入口はこの経路の要求から cookie と Authorization を外してセッションを読まず、要求の記録には経路も
 * 要求の識別子もIPアドレスも残さない。配備の基盤が残す記録は導入先が扱う（`.docs/features/compliance/whistleblowing.md`）。
 */
export const ANONYMOUS_API_PATHS: ReadonlySet<string> = new Set([
  "/compliance/whistleblowing-submissions",
  "/compliance/whistleblowing-follow-ups",
])

/** 末尾のスラッシュの有無を区別せずに照合する。 */
export function isAnonymousApiPath(path: string) {
  return ANONYMOUS_API_PATHS.has(path.length > 1 ? path.replace(/\/+$/u, "") : path)
}
