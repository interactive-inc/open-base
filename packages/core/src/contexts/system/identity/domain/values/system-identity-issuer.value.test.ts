import { expect, test } from "vitest"
import { SystemIdentityIssuerValue } from "@open-base/core/system/identity/domain/values/system-identity-issuer.value"

test("発行元は HTTPS と手元の HTTP だけをオリジンとして認める", () => {
  for (const value of [
    "https://example.test",
    "http://localhost:8000",
    "http://127.0.0.1",
    "http://[::1]",
  ]) {
    expect(new SystemIdentityIssuerValue({ issuer: new URL(value) }).isSecureOrigin).toBe(true)
  }
  for (const value of [
    "http://example.test",
    "ftp://localhost",
    "https://user@example.test",
    "https://example.test/path",
    "https://example.test/?q",
    "https://example.test/#fragment",
  ]) {
    expect(new SystemIdentityIssuerValue({ issuer: new URL(value) }).isSecureOrigin).toBe(false)
  }
})

test("パスを許す用途とオリジンの指定を区別し、入力 URL の変更を引き継がない", () => {
  const issuer = new URL("https://example.test/path")
  const source = new SystemIdentityIssuerValue({ issuer })
  issuer.pathname = "/"
  expect(source.isSecure).toBe(true)
  expect(source.isSecureOrigin).toBe(false)
})
