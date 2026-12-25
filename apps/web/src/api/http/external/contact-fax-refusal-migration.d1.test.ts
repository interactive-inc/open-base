import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const target = names.findIndex((name) => name.endsWith("_contact_fax_refusal.sql"))
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")

const account = crypto.randomUUID()

type Json = Record<string, unknown>

/** FAXを断られた記録の項目が無かったときの版。 */
const contactOf = (extra: Json = {}): Json & { id: string } => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  owner: { type: "person", person_id: crypto.randomUUID() },
  channel: { type: "fax", number: "03-0000-0001" },
  purpose: "work",
  valid_from: null,
  valid_until: null,
  marketing_email: null,
  status: "active",
  ...extra,
})

test("前の連絡先の版を一つも変えず、断られていない連絡先として読め、FAXを断られた記録だけを新しく守る", async () => {
  const db = await createLocalD1Database({ schema: names.slice(0, target).map(read).join("\n") })
  const insert = (snapshot: Json) =>
    db
      .prepare(
        "INSERT INTO contact_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        snapshot.id,
        Number(snapshot.expected_revision) + 1,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify(snapshot),
      )
      .run()
  const rows = async () =>
    (await db.prepare("SELECT * FROM contact_revisions ORDER BY record_id, revision").all()).results
  const remove = (id: string) =>
    db.prepare("DELETE FROM contact_revisions WHERE record_id = ?").bind(id).run()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()

  const fax = contactOf()
  const other = contactOf()
  const called = contactOf({
    channel: { type: "phone", number: "03-0000-0000" },
    call_refusal: { on: "2027-04-01", note: null },
  })
  for (const contact of [fax, { ...fax, expected_revision: 1 }, other, called]) {
    await insert(contact)
  }
  const before = await rows()
  await execSql(db, names.slice(target).map(read).join("\n"))
  expect(before).toHaveLength(4)
  expect(await rows()).toEqual(before)

  const contacts = new ContactRepository(
    withRevisionAccess(createContext(db), {
      guards: [],
      accountId: account,
      requestId: crypto.randomUUID(),
      now: new Date("2027-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    }),
  )
  expect(await contacts.list({ id: fax.id, history: true, offset: 0, limit: 50 })).toMatchObject([
    { fax_refusal: null, undeliverable_on: null },
    { fax_refusal: null, undeliverable_on: null },
  ])
  expect((await contacts.load(fax.id, crypto.randomUUID())).latest?.version).toMatchObject({
    channel: fax.channel,
    fax_refusal: null,
  })

  const refused = { ...fax, expected_revision: 2, fax_refusal: { on: "2027-04-02", note: null } }
  await insert(refused)
  for (const change of [
    { fax_refusal: undefined },
    { fax_refusal: null },
    { fax_refusal: { on: "2027-04-01", note: null } },
  ]) {
    await expect(insert({ ...refused, expected_revision: 3, ...change })).rejects.toThrow(
      /contact_fax_refusal_removed/,
    )
  }
  await expect(remove(fax.id)).rejects.toThrow(/contact_consent_retained/)
  await expect(remove(called.id)).rejects.toThrow(/contact_consent_retained/)
  await remove(other.id)
})
