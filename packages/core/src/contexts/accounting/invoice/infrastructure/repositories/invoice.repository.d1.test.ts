import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"
import {
  draftOf,
  issuer,
  taxOf,
} from "@open-base/core/accounting/invoice/test/invoice.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"

test("番号の索引とtriggerは請求書の入ったDBに当たって行を変えず、前からある請求書に番号を付けるか、付けずに取り消せる", async () => {
  const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((name) => name.endsWith(".sql"))
    .sort()
  const migration = names.find((name) => name.endsWith("_invoice_numbers.sql"))!
  const sqlOf = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
  const db = await createLocalD1Database({
    schema: names
      .filter((name) => name < migration)
      .map(sqlOf)
      .join("\n"),
  })
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const append = (fields: ReturnType<typeof draftOf>, revision: number) => {
    const tax = taxOf(fields.lines)
    const approval =
      fields.status === "draft" ? null : { application_number: 1, invoice_revision: revision - 1 }
    return db
      .prepare(
        "INSERT INTO invoice_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        fields.id,
        revision,
        accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-10T00:00:00.000Z",
        JSON.stringify({
          ...fields,
          expected_revision: revision - 1,
          issuer,
          tax_result: tax,
          total_minor: tax.total_minor,
          prepared_by: accountId,
          approval,
        }),
      )
      .run()
  }
  const issued = { status: "issued", change: { type: "issued", application_number: 1 } } as const
  const voided = { status: "voided", change: { type: "voided", application_number: 1 } } as const
  const [draft, unnumbered] = [draftOf(), draftOf()]
  await append(draft, 1)
  await append(unnumbered, 1)
  await append({ ...unnumbered, ...issued }, 2)
  const rows = async () =>
    (await db.prepare("SELECT * FROM invoice_revisions ORDER BY rowid").all()).results
  const before = await rows()
  await execSql(db, sqlOf(migration))
  expect(before).toHaveLength(3)
  expect(await rows()).toEqual(before)

  await append({ ...unnumbered, ...voided }, 3)
  const numbered = { ...draft, number: "INV-001" }
  await append({ ...numbered, change: { type: "revised" } }, 2)
  await expect(append({ ...numbered, ...issued, number: "INV-002" }, 3)).rejects.toThrow(
    "invoice_content_changed",
  )
  await expect(append(draftOf({ number: "INV-001" }), 1)).rejects.toThrow("invoice_number_taken")
  await append({ ...numbered, ...issued }, 3)

  const queries: string[] = []
  const invoices = new InvoiceRepository(
    withRevisionAccess(
      createContext({
        prepare: (query) => {
          queries.push(query)
          return db.prepare(query)
        },
        batch: db.batch.bind(db),
      }),
      {
        guards: [],
        accountId,
        requestId: crypto.randomUUID(),
        now: new Date("2027-04-11T00:00:00.000Z"),
        disclose: async () => {},
        audit: () => [],
      },
    ),
  )
  const plans = async () => {
    const found = await Promise.all(
      queries
        .splice(0)
        .filter((query) => query.includes("invoice_revisions"))
        .map((query) =>
          db
            .prepare(`EXPLAIN QUERY PLAN ${query}`)
            .bind(...Array.from(query.matchAll(/\?/g), () => 1))
            .all<{ detail: string }>(),
        ),
    )
    return found.flatMap((plan) => plan.results.map((step) => step.detail))
  }
  const page = { offset: 0, limit: 50, history: false }
  expect(await invoices.list({ ...page, number: "INV-001" })).toMatchObject([
    { id: draft.id, revision: 3, number: "INV-001", issue: { number: 2 } },
  ])
  expect(await plans()).toContain("SEARCH current USING INDEX invoice_number (<expr>=?)")
  expect(await invoices.isNumberTaken(unnumbered.id, "INV-001")).toBe(true)
  expect(await plans()).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^SEARCH invoice_revisions USING .*INDEX invoice_number/),
    ]),
  )
  expect(await invoices.isNumberTaken(draft.id, "INV-001")).toBe(false)
  expect(await invoices.list({ ...page, id: unnumbered.id })).toMatchObject([
    { revision: 3, status: "voided" },
  ])
})
