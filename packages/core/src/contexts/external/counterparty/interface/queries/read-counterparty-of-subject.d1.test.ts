import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadCounterpartyOfSubject } from "@open-base/core/external/counterparty/interface/queries/read-counterparty-of-subject"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

test("組織か人物を主体とする取引先を、利用を止めたものも含めて、主体の索引で引く", async () => {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: string[] = []

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const record = (id: string, revision: number, subject: object, status = "active") =>
    db
      .prepare(
        "INSERT INTO counterparty_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        id,
        revision,
        accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2026-04-01T00:00:00.000Z",
        JSON.stringify({ id, expected_revision: revision - 1, name: "Example", subject, status }),
      )
      .run()

  const read = new ReadCounterpartyOfSubject(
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
        accountId,
        requestId: crypto.randomUUID(),
        now: new Date("2026-04-01T00:00:00.000Z"),
        disclose: async () => {},
        audit: () => [],
      },
    ),
  )

  const organization = { type: "organization" as const, id: crypto.randomUUID() }
  const person = { type: "person" as const, id: crypto.randomUUID() }
  const company = crypto.randomUUID()
  const individual = crypto.randomUUID()
  await record(company, 1, organization)
  await record(company, 2, organization, "inactive")
  await record(individual, 1, person)

  expect(await read.execute(organization)).toBe(company)
  expect(await read.execute(person)).toBe(individual)
  expect(await read.execute({ ...person, type: "organization" })).toBeNull()
  expect(await read.execute({ ...person, id: crypto.randomUUID() })).toBeNull()

  const plan = await db
    .prepare(`EXPLAIN QUERY PLAN ${issued[0]}`)
    .bind(organization.id, organization.type)
    .all<{ detail: string }>()
  expect(plan.results.map((step) => step.detail)).toEqual([
    "SEARCH counterparty_catalog_revisions USING INDEX counterparty_subject (<expr>=?)",
  ])
})
