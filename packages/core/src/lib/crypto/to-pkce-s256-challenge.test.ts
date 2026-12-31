import { describe, expect, test } from "vitest"
import { createHash } from "node:crypto"
import { toPkceS256Challenge } from "@open-base/core/lib/crypto/to-pkce-s256-challenge"

describe("S256 の照合値", () => {
  test("UTF-8 の入力を標準の URL 表記に変換する", async () => {
    for (const verifier of ["sample".repeat(8), "a-._~".repeat(20), "文字列"]) {
      const expected = createHash("sha256").update(verifier, "utf8").digest("base64url")
      expect(await toPkceS256Challenge(verifier)).toBe(expected)
    }
  })
})
