import { expect, test } from "vitest"
import { systemBatchJobStatusSchema } from "@open-base/core/system/delivery/lib/batch/system-batch-job-status"

test("不明な状態を正常終了にしない", () => {
  expect(systemBatchJobStatusSchema.safeParse("completed").success).toBe(true)
  expect(systemBatchJobStatusSchema.safeParse("unknown").success).toBe(false)
})
