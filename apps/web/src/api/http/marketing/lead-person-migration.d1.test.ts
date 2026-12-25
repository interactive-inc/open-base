import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ConvertLead } from "@open-base/core/marketing/lead/application/convert-lead"
import { RecordLead } from "@open-base/core/marketing/lead/application/record-lead"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const target = names.findIndex((name) => name.endsWith("_lead_person.sql"))
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")

test("前からあるリードの行を変えず、人物を指さないリードとして読め、再送が通り、取引を始められる", async () => {
  const db = await createLocalD1Database({ schema: names.slice(0, target).map(read).join("\n") })
  const account = crypto.randomUUID()
  const key = crypto.randomUUID()
  // 人物と、取引を始めた日の項目が無かったときの版。
  const { person_id: _person, ...lead } = leadOf({ person_name: "Alex Example" })
  const working = { ...lead, expected_revision: 1, status: "working" as const, reason: "Called" }
  const insert = (snapshot: typeof lead, sent: string) =>
    db
      .prepare(
        "INSERT INTO lead_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        snapshot.id,
        snapshot.expected_revision + 1,
        account,
        crypto.randomUUID(),
        sent,
        "2027-04-01T00:00:00.000Z",
        JSON.stringify(snapshot),
      )
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
      )
      .bind(account),
    insert(lead, crypto.randomUUID()),
    insert(working, key),
  ])
  const rows = async () =>
    (await db.prepare("SELECT * FROM lead_revisions ORDER BY revision").all()).results
  const before = await rows()
  await execSql(db, names.slice(target).map(read).join("\n"))
  expect(before).toHaveLength(2)
  expect(await rows()).toEqual(before)

  const context = withRevisionAccess(createContext(db), {
    guards: [],
    accountId: account,
    requestId: crypto.randomUUID(),
    now: new Date("2027-07-01T00:00:00.000Z"),
    disclose: async () => {},
    audit: () => [],
  })
  const leadRepository = new LeadRepository(context)
  expect((await leadRepository.load(lead.id, key)).latest?.version).toMatchObject({
    status: "working",
    person_id: null,
    converted_on: null,
  })
  expect(
    await new RecordLead(context, { leadRepository }).execute({
      ...working,
      person_id: null,
      today: "2027-07-01",
      isOwnerActive: false,
      isOrganizationKnown: false,
      isPersonKnown: false,
      key,
    }),
  ).toEqual({ id: lead.id, revision: 2 })

  const person_id = crypto.randomUUID()
  expect(
    await new ConvertLead(context, { leadRepository }).execute({
      id: lead.id,
      expected_revision: 2,
      organization_id: null,
      person_id,
      converted_on: "2027-07-01",
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: lead.id, revision: 3 })
  expect((await rows()).slice(0, 2)).toEqual(before)
  expect(
    await leadRepository.list({ history: false, offset: 0, limit: 50, person_id }),
  ).toMatchObject([{ id: lead.id, revision: 3, status: "converted", converted_on: "2027-07-01" }])
})
