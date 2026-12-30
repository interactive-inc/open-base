import { expect, test } from "vitest"
import { toHex } from "@open-base/core/lib/crypto/to-hex"

test("空のバッファと、バッファのうち指定された区間だけを変換する", () => {
  const bytes = Uint8Array.of(1, 0, 10, 15, 16, 255, 2)
  expect(toHex(new ArrayBuffer(0))).toBe("")
  expect(toHex(bytes.subarray(1, 6))).toBe("000a0f10ff")
  expect(toHex(bytes.buffer)).toBe("01000a0f10ff02")
})

test("標準の変換を持たないバイト列でも同じ表記になる", () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, index) => index)
  const expected = toHex(bytes)
  Object.defineProperty(bytes, "toHex", { value: undefined })
  expect(toHex(bytes)).toBe(expected)
})
