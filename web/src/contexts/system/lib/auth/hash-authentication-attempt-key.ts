import { LoginRateLimitKeyValue } from "@system/domain/values/auth/login-rate-limit-key.value"

/** 用途を含むキーを固定長にし、入力を切らずに保存上限と識別情報の露出を抑える。 */
export async function hashAuthenticationAttemptKey(
  identifier: string,
  purpose: "password" | "machine" | "passkey" = "password",
): Promise<string> {
  const key = LoginRateLimitKeyValue.attempt(identifier, purpose).toString()
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))
  const hexadecimal = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("")

  return `login:${purpose}:${hexadecimal}`
}
