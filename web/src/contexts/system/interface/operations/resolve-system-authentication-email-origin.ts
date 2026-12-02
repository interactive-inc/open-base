import { AuthenticationEmailOriginValue } from "@system/domain/values/authentication-email-origin.value"

/** 製品側の認証メールにも共通の安全な接続条件を適用する。 */
export function resolveSystemAuthenticationEmailOrigin(origin: string): string {
  return new AuthenticationEmailOriginValue(origin).toString()
}
