import { expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadOrderLineProjects } from "@open-base/core/delivery/project/interface/queries/read-order-line-projects"
import { ReadProjectOrderLine } from "@open-base/core/delivery/project/interface/queries/read-project-order-line"

test("受注の明細と、それを引き受けた案件を、どちらからも最初の版だけで、索引を使ってたどる", async () => {
  const db = await createLocalD1Database()
  const person = (await createGovernanceTaskTestContext(db)).people[0]!
  const issued: string[] = []
  const context = createContext({
    prepare: (query) => {
      issued.push(query)
      return db.prepare(query)
    },
    batch: db.batch.bind(db),
  })

  const allocation = { order_id: crypto.randomUUID(), line_number: 2, quantity: 1 }
  await db
    .prepare(
      "INSERT INTO order_catalog_revisions(record_id,revision,actor_account_id,idempotency_key,recorded_at,request_id,snapshot_json) VALUES(?,1,?,?,'2027-04-01T00:00:00.000Z',?,?)",
    )
    .bind(
      allocation.order_id,
      person.accountId,
      crypto.randomUUID(),
      crypto.randomUUID(),
      JSON.stringify({ id: allocation.order_id, expected_revision: 0, status: "confirmed" }),
    )
    .run()

  /** 案件の版を、渡した数だけ置く。最後の版は取り消した案件にする。 */
  const project = async (revisions: number, extra: object = {}) => {
    const id = crypto.randomUUID()
    await db
      .prepare("INSERT INTO project_records(id,kind,employee_id) VALUES(?,'project',?)")
      .bind(id, person.employeeId)
      .run()
    for (let revision = 1; revision <= revisions; revision++) {
      await db
        .prepare(
          "INSERT INTO project_revisions(record_id,revision,actor_account_id,idempotency_key,reason,recorded_at,request_id,snapshot_json) VALUES(?,?,?,?,NULL,'2027-04-01T00:00:00.000Z',?,?)",
        )
        .bind(
          id,
          revision,
          person.accountId,
          crypto.randomUUID(),
          crypto.randomUUID(),
          JSON.stringify({
            id,
            expected_revision: revision - 1,
            kind: "project",
            customer_id: crypto.randomUUID(),
            owner_employee_id: person.employeeId,
            status: revision > 1 ? "cancelled" : "active",
            ...extra,
          }),
        )
        .run()
    }
    return id
  }
  const [taken, cancelled] = [await project(1, { allocation }), await project(2, { allocation })]
  const other = await project(1, { allocation: { ...allocation, line_number: 1 } })
  const plain = await project(1)

  const projectsOf = (lineNumber: number, orderId = allocation.order_id) =>
    new ReadOrderLineProjects(context).execute({ orderId, lineNumber })
  const lineOf = (projectId: string) => new ReadProjectOrderLine(context).execute({ projectId })
  expect((await projectsOf(2)).toSorted()).toEqual([taken, cancelled].toSorted())
  expect(await projectsOf(1)).toEqual([other])
  expect(await projectsOf(3)).toEqual([])
  expect(await projectsOf(2, crypto.randomUUID())).toEqual([])
  expect(await lineOf(cancelled)).toEqual({ order_id: allocation.order_id, line_number: 2 })
  expect(await lineOf(plain)).toBeNull()
  expect(await lineOf(crypto.randomUUID())).toBeNull()

  for (const [query, index] of [
    [issued[0]!, "project_order_line"],
    [issued[4]!, "sqlite_autoindex_project_revisions_1"],
  ] as const) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from({ length: query.split("?").length - 1 }, () => taken))
      .all<{ detail: string }>()
    expect(plan.results.map((step) => step.detail).join("\n")).toContain(`USING INDEX ${index}`)
  }
})
