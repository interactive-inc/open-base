const CREDENTIAL_ISSUING_PATHS: ReadonlySet<string> = new Set([
  "/system/browser-login-codes",
  "/system/oauth/authorizations",
  "/system/oauth/mcp-grants",
])

/** 利用者の資格で代理実行する要求の上限と、別の資格を発行させないための経路の制限。 */
export class DelegatedRequestPolicyService {
  static readonly maxPathLength = 2_048
  static readonly maxQueryEntries = 100
  static readonly maxQueryKeyLength = 200
  static readonly maxQueryValueLength = 2_000
  static readonly maxRequestBodyBytes = 1_000_000
  static readonly maxResponseBodyBytes = 1_000_000

  /** 経路の選択と同じく符号化を一度だけ戻す。大文字小文字と末尾の / の違いは無視する。 */
  allowsPath(path: string): boolean {
    if (
      path.length > DelegatedRequestPolicyService.maxPathLength ||
      !path.startsWith("/") ||
      path.startsWith("//") ||
      /[\\?#\s\p{Cc}]/u.test(path)
    ) {
      return false
    }

    // 区切りの / が増えるのを防いでから、パス全体を一度に復号する。
    if (/%2f/iu.test(path)) {
      return false
    }

    try {
      const decoded = decodeURIComponent(path)

      for (const segment of decoded.split("/")) {
        if (segment === "." || segment === "..") {
          return false
        }
      }

      return (
        new URL(path, "http://localhost").pathname === path &&
        !CREDENTIAL_ISSUING_PATHS.has(decoded.replace(/\/+$/u, "").toLowerCase())
      )
    } catch {
      return false
    }
  }
}
