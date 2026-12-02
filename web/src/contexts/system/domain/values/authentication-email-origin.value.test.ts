import { expect, test } from "bun:test"
import { AuthenticationEmailOriginValue } from "@system/domain/values/authentication-email-origin.value"

test.each([
  ["http://identity.example.test/path", "https://identity.example.test"],
  ["https://identity.example.test:8443/path", "https://identity.example.test:8443"],
  ["http://127.0.0.1:8080", "http://127.0.0.1:8080"],
  ["http://[::1]:8080", "http://[::1]:8080"],
  ["http://127.0.0.2", "https://127.0.0.2"],
  ["http://localhost.example.test", "https://localhost.example.test"],
])("認証メールの接続元を正規化する %s", (origin, expectedOrigin) => {
  expect(new AuthenticationEmailOriginValue(origin).toString()).toBe(expectedOrigin)
})

test.each(["file:///tmp/private", "javascript:alert(1)", "ftp://identity.example.test", "invalid"])(
  "Web以外の接続元を拒否する %s",
  (origin) => {
    expect(() => new AuthenticationEmailOriginValue(origin)).toThrow(TypeError)
  },
)
