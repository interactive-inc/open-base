/**
 * 資格の追加・委任には、セッション発行後の停止と失効も反映する。パスキーの操作は、サインインの二つを除いて
 * 本人のセッションで資格を読むか変える。
 */
export function requiresCurrentSession(path: string): boolean {
  return (
    path === "/device" ||
    path === "/device/approve" ||
    path === "/device/deny" ||
    (path.startsWith("/passkey/") &&
      path !== "/passkey/generate-authenticate-options" &&
      path !== "/passkey/verify-authentication") ||
    path === "/list-sessions" ||
    path.startsWith("/revoke-")
  )
}
