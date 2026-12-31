import { describe, expect, test } from "vitest"
import { decodeBase64 } from "@open-base/core/lib/crypto/decode-base64"
import { fromBase64 } from "@open-base/core/lib/crypto/from-base64"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"
import { bytesToBase64Url } from "@open-base/core/lib/utils"

describe("バイト列の変換", () => {
  test("標準と URL 用の表記を呼び出し側が選べる", () => {
    const bytes = Uint8Array.of(251, 255)
    expect(toBase64(bytes)).toBe("+/8=")
    expect(bytesToBase64Url(bytes)).toBe("-_8")
    expect(fromBase64("+/8=")).toEqual(bytes)
    expect(fromBase64("-_8", "base64url")).toEqual(bytes)
    expect(fromBase64("-_8=", "base64url")).toEqual(bytes)
    expect(decodeBase64("+/8")).toEqual(bytes)
    expect(fromBase64("")).toEqual(new Uint8Array())
  })

  test("読めない入力では呼び出し元が選んだ形で失敗する", () => {
    for (const invalid of ["-_8", ".", "a", "abc=="]) {
      expect(() => fromBase64(invalid)).toThrow()
      expect(decodeBase64(invalid)).toBeNull()
    }
  })

  test("全てのバイト値を含む大きな添付も標準の変換の有無で結果が変わらない", () => {
    const bytes = Uint8Array.from({ length: 512 * 1024 }, (_, index) => index % 256)
    const encoded = toBase64(bytes)
    Object.defineProperty(bytes, "toBase64", { value: undefined })
    expect(toBase64(bytes)).toBe(encoded)
    const decoded = fromBase64(encoded)
    expect(decoded.length).toBe(bytes.length)
    expect(decoded.every((value, index) => value === bytes[index])).toBe(true)
  })
})
