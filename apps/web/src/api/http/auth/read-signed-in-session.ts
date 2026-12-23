import type { SignInMethod } from "./sign-in-method"
import type { SystemSignedInSessionChannel } from "@/api/http/auth/system-signed-in-session-channel"
import { readSessionAuthenticatedAt } from "@/api/http/auth/read-session-authenticated-at"

type BetterAuthState = Readonly<{
  session: Readonly<{
    id: string
    userId: string
    createdAt: Date
    expiresAt: Date
    accountTokenVersion?: unknown
    authenticationMethod?: unknown
    authenticatedAt?: unknown
  }>
}>

/**
 * Better Authが検証したセッションを、Systemへ渡す形へ変える。
 * 作成時に記録した認証方式とtoken版が無いセッションは、認証に使わない。
 */
export function readSignedInSession(
  state: BetterAuthState | null,
  selectedMethod?: SignInMethod | null,
): ReturnType<SystemSignedInSessionChannel<object>["read"]> {
  if (state === null) {
    return null
  }
  const method = state.session.authenticationMethod
  if (
    selectedMethod === null ||
    (selectedMethod !== undefined && method !== "device" && method !== selectedMethod)
  ) {
    return null
  }
  const tokenVersion = state.session.accountTokenVersion
  if (method !== "password" && method !== "passkey" && method !== "oidc" && method !== "device") {
    return null
  }
  if (typeof tokenVersion !== "number" || !Number.isSafeInteger(tokenVersion) || tokenVersion < 0) {
    return null
  }
  const authenticatedAt = readSessionAuthenticatedAt(state.session)
  const expiresAt = new Date(state.session.expiresAt)
  const createdAt = new Date(state.session.createdAt)
  if (
    (authenticatedAt !== null && !Number.isSafeInteger(authenticatedAt.getTime())) ||
    !Number.isSafeInteger(createdAt.getTime()) ||
    !Number.isSafeInteger(expiresAt.getTime())
  ) {
    return null
  }
  return Object.freeze({
    accountId: state.session.userId,
    sessionId: state.session.id,
    authenticatedAt,
    createdAt,
    expiresAt,
    method,
    accountTokenVersion: tokenVersion,
  })
}
