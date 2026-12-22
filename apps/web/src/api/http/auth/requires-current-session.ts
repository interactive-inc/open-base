import { passkeyPaths } from "./auth-path-policy.ts"

/** 資格の追加・委任には、セッション発行後の停止と失効も反映する。 */
export function requiresCurrentSession(path: string): boolean {
  return (
    path === "/device" ||
    path === "/device/approve" ||
    path === "/device/deny" ||
    (passkeyPaths.has(path) &&
      path !== "/passkey/generate-authenticate-options" &&
      path !== "/passkey/verify-authentication") ||
    path === "/list-sessions" ||
    path.startsWith("/revoke-")
  )
}
