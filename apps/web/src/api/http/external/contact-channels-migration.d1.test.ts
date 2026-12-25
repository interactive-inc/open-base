import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const names = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const migrationName = names.find((name) => name.endsWith("_contact_channels.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const person = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d"
const organization = "2c3d4e5f-6071-4b8c-9d0e-1f2a3b4c5d6e"
const department = "3d4e5f60-7182-4c9d-8e1f-2a3b4c5d6e7f"

type Json = Record<string, unknown>

const contactOf = (extra: Json = {}): Json & { id: string } => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  owner: { type: "person", person_id: person },
  channel: { type: "phone", number: "+81-3-0000-0000" },
  purpose: "work",
  valid_from: null,
  valid_until: null,
  marketing_email: null,
  status: "active",
  ...extra,
})

const consent = { on: "2026-05-01", evidence: { kind: "form", reference: null } }

/** 移行の前の表に、持ち主と手段の種類をそろえた版を入れ、移行を流したDBを返す。 */
async function prepare() {
  const db = await createLocalD1Database({ schema: prior })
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
        "2026-01-01T00:00:00.000Z",
        JSON.stringify(snapshot),
      )
      .run()
  const rows = async () =>
    (await db.prepare("SELECT * FROM contact_revisions ORDER BY record_id, revision").all()).results
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  const phone = contactOf()
  const email = contactOf({
    owner: { type: "affiliation", affiliation_id: crypto.randomUUID() },
    channel: { type: "email", address: "You@example.com" },
    marketing_email: { consent, refusal: null },
    reason: "Signed up",
  })
  const address = contactOf({
    owner: { type: "organization", organization_id: organization },
    channel: { type: "address", country: "JP", postal_code: "100-0000", lines: ["1-1 Example"] },
  })
  const voided = contactOf({
    owner: { type: "department", organization_id: organization, department_id: department },
    status: "voided",
  })
  await insert(phone)
  await insert({ ...phone, expected_revision: 1, purpose: "billing" })
  await insert(email)
  await insert(address)
  await insert(voided)
  const before = await rows()

  await execSql(db, migration)
  return { db, insert, rows, before, phone, email, address, voided }
}

test("連絡先の版を一つも変えずに残し、前の版にもFAX、住所の区分け、電話を断られた記録を足せる", async () => {
  const { db, insert, rows, before, phone, address } = await prepare()
  expect(before).toHaveLength(5)
  expect(await rows()).toEqual(before)
  expect(
    (await db.prepare("SELECT name FROM sqlite_master WHERE name LIKE '%contact_revisions%'").all())
      .results,
  ).toContainEqual({ name: "contact_revisions" })

  await insert({
    ...phone,
    expected_revision: 2,
    call_refusal: { on: "2026-06-01", note: null },
  })
  await insert({
    ...address,
    expected_revision: 1,
    channel: { ...(address.channel as Json), region: "Tokyo", city: "Chiyoda", lines: [] },
  })
  await insert(contactOf({ channel: { type: "fax", number: "03-0000-0000" }, call_refusal: null }))

  for (const extra of [
    { channel: { type: "pager", number: "03-0000-0000" } },
    { channel: { type: "fax", number: "" } },
    { channel: { type: "address", country: null, postal_code: null, lines: [] } },
    { channel: { type: "address", country: null, postal_code: null, region: 13, lines: ["1-1"] } },
    { channel: { type: "address", country: null, postal_code: null, region: "Tokyo" } },
    { channel: { type: "fax", number: "1" }, call_refusal: { on: "2026-06-01", note: null } },
    { call_refusal: { note: "No sales calls" } },
    { call_refusal: { on: "2026-06", note: null } },
    { call_refusal: { on: "2026-06-01" } },
    { call_refusal: "2026-06-01" },
  ]) {
    await expect(insert(contactOf(extra))).rejects.toThrow(/CHECK constraint failed/)
  }
})

test("版の連番、更新の拒否、持ち主と手段の固定、取消、同意と拒否を守るtriggerが残る", async () => {
  const { db, insert, phone, email, voided } = await prepare()
  await expect(insert({ ...phone, expected_revision: 3 })).rejects.toThrow(
    /catalog_revision_conflict/,
  )
  await expect(
    db.prepare("UPDATE contact_revisions SET request_id = 'changed'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)

  for (const change of [
    { owner: { type: "person", person_id: organization } },
    { channel: { type: "fax", number: "+81-3-0000-0000" } },
  ]) {
    await expect(insert({ ...phone, expected_revision: 2, ...change })).rejects.toThrow(
      /contact_subject_fixed/,
    )
  }
  await expect(insert({ ...voided, expected_revision: 1 })).rejects.toThrow(/contact_voided/)
  await expect(insert({ ...email, expected_revision: 1, marketing_email: null })).rejects.toThrow(
    /contact_marketing_record_removed/,
  )

  const refused = { ...phone, expected_revision: 2, call_refusal: { on: "2026-06-01", note: null } }
  await insert(refused)
  for (const change of [
    { call_refusal: undefined },
    { call_refusal: null },
    { call_refusal: { on: "2026-05-31", note: null } },
  ]) {
    await expect(insert({ ...refused, expected_revision: 3, ...change })).rejects.toThrow(
      /contact_call_refusal_removed/,
    )
  }

  const remove = (id: string) =>
    db.prepare("DELETE FROM contact_revisions WHERE record_id = ?").bind(id).run()
  await expect(remove(phone.id)).rejects.toThrow(/contact_consent_retained/)
  await expect(remove(email.id)).rejects.toThrow(/contact_consent_retained/)
  await remove(voided.id)
})
