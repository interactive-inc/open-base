/**
 * セッションを作った認証の時刻。OIDCではIdPでの認証時刻が記録されていればそれを使い、
 * セッションの作成時刻より新しくは扱わない。
 */
export function readSessionAuthenticatedAt(
  session: Readonly<{ createdAt: Date; authenticatedAt?: unknown; authenticationMethod?: unknown }>,
): Date | null {
  const createdAt = new Date(session.createdAt).getTime()
  const recorded = session.authenticatedAt
  if (
    session.authenticationMethod === "oidc" &&
    (typeof recorded !== "number" || !Number.isSafeInteger(recorded))
  ) {
    return null
  }
  const authenticatedAt =
    typeof recorded === "number" && Number.isSafeInteger(recorded)
      ? Math.min(recorded, createdAt)
      : createdAt
  return new Date(authenticatedAt)
}
