import { SystemBootstrapTokenValue } from "@open-base/core/system/identity/domain/values/system-bootstrap-token.value"
import { describe, expect, test } from "vitest"

function tokenOf(value: string): SystemBootstrapTokenValue {
  const token = SystemBootstrapTokenValue.create(value)

  if (token === null) {
    throw new Error("expected a bootstrap token")
  }

  return token
}

describe("SystemBootstrapTokenValue", () => {
  test("同じ文字列だけを一致とする", async () => {
    const token = tokenOf("bootstrap-secret-1")

    expect(await token.matches("bootstrap-secret-1")).toBe(true)
    expect(await token.matches("bootstrap-secret-2")).toBe(false)
  })

  test("空文字と長さの違う文字列を区別する", async () => {
    const token = tokenOf("bootstrap-secret-1")

    expect(await token.matches("")).toBe(false)
    expect(await token.matches("bootstrap-secret-1-longer")).toBe(false)
  })

  test("Unicodeを正規化せずbyte単位で比較する", async () => {
    expect(
      await tokenOf("起動用のパスワード🔐-0123456789").matches("起動用のパスワード🔐-0123456789"),
    ).toBe(true)
    expect(await tokenOf("bootstrap-secret-é").matches("bootstrap-secret-e\u0301")).toBe(false)
  })
})
