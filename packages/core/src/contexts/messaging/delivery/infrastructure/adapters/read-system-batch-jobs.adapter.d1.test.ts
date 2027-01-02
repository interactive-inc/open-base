import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadSystemBatchJobsAdapter } from "@open-base/core/messaging/delivery/infrastructure/adapters/read-system-batch-jobs.adapter"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { expect, test } from "vitest"

test("不明な状態を正常終了にしない", async () => {
  const database = await createLocalD1Database()
  const insert = (id: string, status: string) =>
    database
      .prepare(`INSERT INTO system_batch_jobs (id, name, status) VALUES (?1, 'nightly', ?2)`)
      .bind(testLiteralId(id), status)
      .run()

  await insert("job-1", "completed")
  await expect(insert("job-2", "unknown")).rejects.toThrow("CHECK constraint failed: status")

  const page = await new ReadSystemBatchJobsAdapter(createContext(database)).readSystemBatchJobs({
    limit: 10,
    offset: 0,
  })
  expect(page).toMatchObject({ jobs: [{ status: "completed" }], total: 1 })
})
