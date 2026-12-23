type AuthSessionMethod = "password" | "passkey" | "oidc" | "device"

/**
 * Better Authがセッションを作ったendpointから認証方式を決める。
 * パスワード、パスキーの認証・登録、OIDCの戻り先、デバイス認証のtoken交換、CLIからの引き継ぎを受け付け、
 * それ以外のセッション作成は拒否する。
 */
export function readAuthSessionMethod(path: string | undefined): AuthSessionMethod | null {
  if (path === "/passkey/verify-authentication" || path === "/passkey/verify-registration") {
    return "passkey"
  }
  if (path === "/sign-in/email") {
    return "password"
  }
  if (path === "/oidc/callback") {
    return "oidc"
  }
  // CLIから引き継いだセッションは、デバイス認証と同じく委任として扱い、直前の本人確認に使わせない。
  if (path === "/device/token" || path === "/cli/callback") {
    return "device"
  }
  return null
}
