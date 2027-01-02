import { AttachmentIntegrityService } from "@open-base/core/attachment/attachment/domain/services/attachment-integrity.service"
import { expect, test } from "vitest"

const service = new AttachmentIntegrityService()
const hash = "a".repeat(64)
const expected = { size: 12, hash }
const copy = { size: 12, generation: "v1" }
const original = { byteSize: 54, storedSize: 12, storedSha256: hash, encoding: "gzip" }

test("原本の識別子が同じでも、保存した表現の違いを見落とさない", () => {
  expect(service.matchesRepresentation(original, { ...original })).toBe(true)
  for (const change of [
    { storedSize: 11 },
    { byteSize: 53 },
    { storedSha256: "b".repeat(64) },
    { encoding: "identity" },
  ]) {
    expect(service.matchesRepresentation(original, { ...original, ...change })).toBe(false)
  }
})

test("保存時の照合で原本を裏付けられるのは無変換の場合だけ", () => {
  for (const encoding of ["identity", "gzip", "unknown"]) {
    for (const checksumStatus of ["stored_verified", "declared"]) {
      const record = { encoding, checksumStatus }
      expect(service.originalVerified({ ...record, originalVerifiedAt: null })).toBe(
        encoding === "identity" && checksumStatus === "stored_verified",
      )
      expect(
        service.originalVerified({ ...record, originalVerifiedAt: "2024-04-03T01:23:45Z" }),
      ).toBe(true)
    }
  }
})

test("長さかハッシュが違うときは、一致する世代の記録があっても再利用しない", () => {
  expect(service.copyEvidence(expected, { ...copy, sha256: hash })).toBe("verified")
  expect(service.copyEvidence(expected, { ...copy, size: 11, sha256: hash }, "v1")).toBe(
    "unverified",
  )
  expect(service.copyEvidence(expected, { ...copy, sha256: "f".repeat(64) }, "v1")).toBe(
    "unverified",
  )
  expect(service.copyEvidence({ ...expected, hash: "" }, copy, "v1")).toBe("unverified")
})

test("全体のハッシュがない場合だけ同じ世代での照合を求める", () => {
  expect(service.copyEvidence(expected, copy)).toBe("check_generation")
  expect(service.copyEvidence(expected, copy, null)).toBe("unverified")
  expect(service.copyEvidence(expected, copy, "v0")).toBe("unverified")
  expect(service.copyEvidence(expected, copy, "v1")).toBe("verified")
  expect(service.copyEvidence(expected, { ...copy, generation: "" }, "")).toBe("unverified")
})
