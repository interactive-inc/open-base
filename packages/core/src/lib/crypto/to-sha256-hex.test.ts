import { expect, test } from "vitest"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

test("toSha256Hex is deterministic", async () => {
  expect(await toSha256Hex("open-base")).toHaveLength(64)
  expect(await toSha256Hex("open-base")).toBe(await toSha256Hex("open-base"))
})

test("バイト列は指定した範囲だけを読み、文字列は UTF-8 で扱う", async () => {
  const bytes = new Uint8Array([0, 97, 98, 99, 255])
  expect(await toSha256Hex(bytes.subarray(1, 4))).toBe(
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  )
  expect(await toSha256Hex("申請")).toBe(await toSha256Hex(new TextEncoder().encode("申請")))
})

test("空のバッファと空の文字列を同じ値にし、配列の前後を含めない", async () => {
  expect(await toSha256Hex(new ArrayBuffer(0))).toBe(await toSha256Hex(""))
  const bytes = Uint8Array.of(97, 98, 99)
  expect(await toSha256Hex(bytes.buffer)).toBe(await toSha256Hex("abc"))
})
