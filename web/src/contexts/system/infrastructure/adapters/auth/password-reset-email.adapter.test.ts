import { describe, expect, test } from "bun:test"
import { PasswordResetEmailAdapter } from "@/contexts/system/infrastructure/adapters/auth/password-reset-email.adapter"

describe("buildPasswordResetEmail", () => {
  test("再設定リンクに origin とトークンを埋め込む", () => {
    const content = PasswordResetEmailAdapter.build({
      origin: "https://identity.example.test",
      token: "abc123",
      senderName: "System",
    })

    expect(content.text).toContain("https://identity.example.test/reset-password?token=abc123")
    expect(content.html).toContain("https://identity.example.test/reset-password?token=abc123")
  })
})

test.each([
  ["http://identity.example.test", "https://identity.example.test"],
  ["https://identity.example.test", "https://identity.example.test"],
  ["http://localhost:8080", "http://localhost:8080"],
  ["http://localhost.example.test", "https://localhost.example.test"],
])("認証メールは安全な接続を使う %s", (origin, expectedOrigin) => {
  const content = PasswordResetEmailAdapter.build({
    origin,
    token: "origin-check-token",
    senderName: "System",
  })

  expect(content.text).toContain(`${expectedOrigin}/reset-password?token=origin-check-token`)
  expect(content.html).toContain(`${expectedOrigin}/reset-password?token=origin-check-token`)
})
