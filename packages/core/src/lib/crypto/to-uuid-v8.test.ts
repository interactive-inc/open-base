import { toUuidV8 } from "@open-base/core/lib/crypto/to-uuid-v8"
import { expect, test } from "vitest"

test("版とバリアントだけを固定し、先頭32桁以降には依存しない", () => {
  for (const [i, c] of Array.from("0123456789abcdef").entries()) {
    const input = `1122334455667788${c}abbccddeeff0011`
    const expected = `11223344-5566-8788-${"89ab"[i % 4]}abb-ccddeeff0011`
    expect(toUuidV8(input)).toBe(expected)
    expect(toUuidV8(input + "ff".repeat(16))).toBe(expected)
  }
})

test("32桁を読めないときは識別子を返さない", () => {
  expect(() => toUuidV8("1".repeat(31))).toThrow(TypeError)
  expect(() => toUuidV8("x".repeat(32))).toThrow(TypeError)
})
