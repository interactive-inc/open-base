import { readSessionAuthenticatedAt } from "./read-session-authenticated-at.ts"

/** デバイスの承認や再認証など、直前の本人確認が必要な操作で受け付けるサインインの新しさ。 */
export const FRESH_SIGN_IN_MILLISECONDS = 5 * 60 * 1_000

/** セッションが直前に人のサインイン（パスワード・パスキー・OIDC）で作られたものかを判定する。 */
export function isFreshSignInSession(
  session: Readonly<{ createdAt: Date; authenticationMethod?: unknown; authenticatedAt?: unknown }>,
  now: Date,
): boolean {
  const method = session.authenticationMethod
  const authenticatedAt = readSessionAuthenticatedAt(session)?.getTime() ?? Number.NaN
  return (
    (method === "password" || method === "passkey" || method === "oidc") &&
    Number.isSafeInteger(authenticatedAt) &&
    authenticatedAt <= now.getTime() &&
    now.getTime() - authenticatedAt <= FRESH_SIGN_IN_MILLISECONDS
  )
}
