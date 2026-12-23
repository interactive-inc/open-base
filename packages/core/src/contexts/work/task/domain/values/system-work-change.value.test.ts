import { expect, test } from "vitest"
import { SystemWorkChangeValue } from "@open-base/core/work/task/domain/values/system-work-change.value"

function submission(summary: string) {
  return SystemWorkChangeValue.parse({
    kind: "submit",
    id: "018f2b3c-0000-7000-8000-000000000001",
    commandId: "018f2b3c-0000-7000-8000-000000000002",
    expectedRevision: 1,
    reason: "Submit",
    result: { summary, evidence: [] },
  })
}

test("作業内容は改行と前後の空白を正規化し、空欄と上限超過を拒否する", () => {
  expect(submission(" A\r\nB ")?.action).toMatchObject({ result: { summary: "A\nB" } })
  expect(submission(" \n ")).toBeNull()
  expect(submission("a".repeat(10001))).toBeNull()
})
