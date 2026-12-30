import { WorkEvidenceOrderValue } from "@open-base/core/work/task/domain/values/work-evidence-order.value"
import { expect, test } from "vitest"

test("証拠の入力を変更せず、添付IDの順で固定する。ハッシュが異なる同じIDも重複と扱う", () => {
  const items = Object.freeze(
    ["x", "B", "10", "2"].map((attachmentId) =>
      Object.freeze({ attachmentId, sha256: "a".repeat(64) }),
    ),
  )
  expect(WorkEvidenceOrderValue.hasDistinctAttachments(items)).toBe(true)
  expect(
    WorkEvidenceOrderValue.hasDistinctAttachments([
      ...items,
      { attachmentId: "B", sha256: "b".repeat(64) },
    ]),
  ).toBe(false)
  const actual = new WorkEvidenceOrderValue({ items }).ordered
  expect(actual.map((item) => item.attachmentId)).toEqual(["10", "2", "B", "x"])
  expect(Object.isFrozen(actual)).toBe(true)
  expect(items[0]?.attachmentId).toBe("x")
})
