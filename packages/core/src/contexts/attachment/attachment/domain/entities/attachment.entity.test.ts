import { expect, test } from "vitest"
import { AttachmentEntity } from "@open-base/core/attachment/attachment/domain/entities/attachment.entity"
import { AttachmentContentValue } from "@open-base/core/attachment/attachment/domain/values/attachment-content.value"

const at = new Date("2026-09-01T00:00:00.000Z")
const later = new Date("2026-09-02T00:00:00.000Z")

function reserve(scanState: "pending" | "unscanned" = "pending", wrappedDek = "key") {
  const content = AttachmentContentValue.create({
    contentType: "application/pdf",
    byteSize: 10,
    fileName: " receipt.pdf ",
  })
  if (content instanceof Error) {
    throw content
  }
  return AttachmentEntity.reserve({
    id: "attachment",
    ownerAccountId: "owner",
    content,
    key: { wrappedDek, wrappedDekIv: "key-iv", kekVersion: 1 },
    scanState,
    at,
  })
}

test("予約は本体の置き場所を識別子から決め、名前の前後の空白を除く", () => {
  expect(reserve()).toMatchObject({
    status: "uploading",
    objectKey: "att/attachment",
    fileName: "receipt.pdf",
    scanState: "pending",
    scannedAt: null,
    plaintextSha256: "",
    contentIv: null,
  })
  expect(reserve("unscanned")).toMatchObject({ scanState: "unscanned", scannedAt: at })
})

test("本体を書き終えたら、書きながら求めたハッシュを残して確定する", () => {
  expect(reserve().completeUpload("a".repeat(64))).toEqual({
    ...reserve(),
    status: "pending",
    plaintextSha256: "a".repeat(64),
  })
})

test("消去は鍵だけを捨て、ほかの項目を残す", () => {
  const linked = new AttachmentEntity({ ...reserve(), status: "linked", linkedAt: at })
  expect(linked.erase(later)).toEqual({
    ...linked,
    status: "erased",
    wrappedDek: null,
    wrappedDekIv: null,
    erasedAt: later,
  })
})

test("検査の理由の符号は書式に合うものだけを残す", () => {
  const pending = reserve()
  expect(pending.moveScan("clean", null, later)).toMatchObject({
    scanState: "clean",
    scanReasonCode: null,
    scannedAt: later,
  })
  expect(pending.moveScan("failed", "timeout", later)).toMatchObject({ scanReasonCode: "timeout" })
  expect(pending.moveScan("infected", "Detected: X", later)).toMatchObject({
    scanReasonCode: "unrecognized",
  })
})

test("検査のやり直しは前の理由と時刻を消し、許さない遷移は誤りとして返す", () => {
  const failed = reserve().moveScan("failed", "timeout", later)
  if (failed instanceof Error) {
    throw failed
  }
  expect(failed.moveScan("pending", null, later)).toMatchObject({
    scanState: "pending",
    scanReasonCode: null,
    scannedAt: null,
  })
  expect(reserve().moveScan("pending", null, later)).toMatchObject({
    code: "attachment_scan_transition_invalid",
  })
})

test("鍵の違う添付は、ほかが同じでも一致しない", () => {
  expect(reserve().equals(reserve())).toBe(true)
  expect(reserve().equals(reserve("pending", "another-key"))).toBe(false)
  expect(reserve().equals(reserve().completeUpload("a".repeat(64)))).toBe(false)
})
