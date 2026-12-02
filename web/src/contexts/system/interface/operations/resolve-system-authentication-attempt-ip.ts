import { AuthenticationAttemptIpValue } from "@system/domain/values/auth/authentication-attempt-ip.value"

/** 製品側の試行制限にも同じ接続元の集計単位を適用する。 */
export function resolveSystemAuthenticationAttemptIp(ip: string | null): string {
  return new AuthenticationAttemptIpValue(ip).toString()
}
