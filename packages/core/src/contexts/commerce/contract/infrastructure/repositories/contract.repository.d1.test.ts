import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

test("状態、担当、判断が要る日の範囲で絞る一覧は、契約の全件を読まずに索引で引く", async () => {
  const db = await createLocalD1Database()
  const issued: string[] = []
  const contracts = new ContractRepository(
    withRevisionAccess(
      createContext({
        prepare: (query) => {
          issued.push(query)
          return db.prepare(query)
        },
        batch: db.batch.bind(db),
      }),
      {
        guards: [],
        accountId: crypto.randomUUID(),
        requestId: crypto.randomUUID(),
        now: new Date("2027-04-01T00:00:00.000Z"),
        disclose: async () => {},
        audit: () => [],
      },
    ),
  )
  for (const [condition, step] of [
    [{ status: "draft" }, "contract_status (<expr>=?)"],
    [{ owner_employee_id: "employee:1" }, "contract_owner (<expr>=?)"],
    [{ due_from: "2027-04-01", due_by: "2027-04-30" }, "contract_deadline (<expr>>? AND <expr><?)"],
  ] as const) {
    await contracts.list({ ...condition, history: false, offset: 0, limit: 50 })
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${issued.at(-1)}`)
      .bind(...Array.from(issued.at(-1)!.matchAll(/\?/g), () => 1))
      .all<{ detail: string }>()
    const steps = plan.results.map((row) => row.detail)
    expect(steps).toContain(`SEARCH current USING INDEX ${step}`)
    expect(steps.filter((detail) => detail.startsWith("SCAN"))).toEqual([])
  }
})
