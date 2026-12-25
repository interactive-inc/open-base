import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

test("担当と会社の番号と理由だけを替えた版が足されても前の版を最新とみなし、ほかの項目を替えた版の後は古いとみなす", async () => {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const id = crypto.randomUUID()

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const record = (revision: number, extra: object) =>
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
        JSON.stringify({
          id,
          expected_revision: revision - 1,
          name: "Example",
          aliases: [],
          subject: { type: "organization", id },
          status: "active",
          ...extra,
        }),
      )
      .run()

  const query = new IsCustomerVersionCurrent(createContext(db))
  const isCurrent = (revision: number, name = "Example") => query.execute({ id, revision, name })

  expect(await isCurrent(1)).toBe(false)

  await record(1, { reason: "Register" })
  expect(await isCurrent(1)).toBe(true)
  expect(await isCurrent(1, "Other")).toBe(false)
  expect(await isCurrent(2)).toBe(false)

  await record(2, { owner_employee_id: "employee-1", reason: "Reassign" })
  await record(3, { owner_employee_id: null, code: "C-0001" })
  expect(await isCurrent(1)).toBe(true)
  expect(await isCurrent(3)).toBe(true)

  await record(4, { aliases: ["Sample"], owner_employee_id: null })
  expect(await isCurrent(1)).toBe(false)
  expect(await isCurrent(4)).toBe(true)
})
