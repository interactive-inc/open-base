import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const target = names.findIndex((name) => name.endsWith("_lead_kana_and_fax.sql"))
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")

test("前のリードの版を一つも変えず、足した項目を null で返し、名前とFAXの番号で探せる", async () => {
  const db = await createLocalD1Database({ schema: names.slice(0, target).map(read).join("\n") })
  const accountId = crypto.randomUUID()
  // 読みとFAXを断られた記録と届かなかった日の項目が無かったときの版。
  const lead = leadOf({ company_name: "Example Trading" })
  const append = (snapshot: typeof lead) =>
    db
      .prepare(
        "INSERT INTO lead_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        snapshot.id,
        snapshot.expected_revision + 1,
        accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify(snapshot),
      )
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
      )
      .bind(accountId),
    append(lead),
    append({ ...lead, expected_revision: 1, fax: "03-0000-0001" }),
  ])
  const rows = async () =>
    (await db.prepare("SELECT * FROM lead_revisions ORDER BY revision").all()).results
  const before = await rows()
  await execSql(db, names.slice(target).map(read).join("\n"))
  expect(before).toHaveLength(2)
  expect(await rows()).toEqual(before)

  const leads = new LeadRepository(
    withRevisionAccess(createContext(db), {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date("2027-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    }),
  )
  const added = { company_name_kana: null, email_undeliverable_on: null, fax_refusal: null }
  for (const query of [{ search: "trading" }, { fax: "0300000001" }]) {
    expect(await leads.list({ ...query, history: false, offset: 0, limit: 50 })).toMatchObject([
      { id: lead.id, fax: "03-0000-0001", ...added },
    ])
  }
  expect((await leads.load(lead.id, crypto.randomUUID())).latest?.version).toMatchObject(added)
})
