import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { execSql } from "@system/test/local-d1/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@system/test/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const migrationName = "0046_external_affiliations_contacts.sql"
const prior = readdirSync(directory)
  .filter((name) => name.endsWith(".sql") && name < migrationName)
  .sort()
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const company = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d"
const individual = "2c3d4e5f-6071-4b8c-9d0e-1f2a3b4c5d6e"
const contact = "3d4e5f60-7182-4c9d-8e1f-2a3b4c5d6e7f"
const silent = "4e5f6071-8293-4dae-9f20-3b4c5d6e7f80"
const role = "5f607182-93a4-4ebf-8031-4c5d6e7f8091"

type Row = { record_id: string; revision: number; snapshot_json: string }

async function prepare() {
  const db = await createLocalD1Database({ schema: prior })
  const insert = (table: string, id: string, revision: number, snapshot: unknown) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2026-01-01T00:00:00.000Z",
        JSON.stringify(snapshot),
      )
  const party = (id: string, revision: number, extra: Record<string, unknown>) => ({
    id,
    expected_revision: revision - 1,
    aliases: [],
    status: "active",
    reason: "Register",
    ...extra,
  })
  const grant = (key: string) =>
    db
      .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
      .bind(role, key)
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
      )
      .bind(account),
    insert(
      "counterparty_catalog_revisions",
      company,
      1,
      party(company, 1, { name: "Example", aliases: ["Ex", "Ex"] }),
    ),
    insert(
      "counterparty_catalog_revisions",
      company,
      2,
      party(company, 2, { name: "Example Holdings", aliases: ["Ex", "Ex"] }),
    ),
    insert(
      "counterparty_catalog_revisions",
      individual,
      1,
      party(individual, 1, { name: "Alex Example", party_type: "individual" }),
    ),
    insert("contact_catalog_revisions", contact, 1, {
      id: contact,
      expected_revision: 0,
      name: "Sam Example",
      email: "you@example.com",
      phone: "+81-3-0000-0000",
      affiliations: [
        { customer_id: company, title: "Lead", starts_on: "2026-01-01", ends_on: "2026-03-31" },
        { customer_id: company, starts_on: "2026-04-01", ends_on: null },
        { customer_id: individual, starts_on: "2026-01-01", ends_on: null },
      ],
      status: "active",
      reason: "Register",
    }),
    insert("contact_catalog_revisions", silent, 1, {
      id: silent,
      expected_revision: 0,
      name: "Sam Example",
      email: null,
      phone: null,
      affiliations: [],
      status: "active",
      reason: "Register",
    }),
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:sales','custom','Sales',0,0)",
      )
      .bind(role),
    grant("contact:read"),
    grant("contact:write"),
    grant("counterparty:read"),
    grant("counterparty:write"),
  ])
  await execSql(db, migration)
  const rows = async (table: string) =>
    (
      await db
        .prepare(
          `SELECT record_id,revision,snapshot_json FROM ${table} ORDER BY record_id,revision`,
        )
        .all<Row>()
    ).results.map(
      (row): Record<string, unknown> => ({
        id: row.record_id,
        revision: row.revision,
        ...(JSON.parse(row.snapshot_json) as Record<string, unknown>),
      }),
    )
  return { db, rows, insert }
}

test("取引先ごとに同じIDの組織か人物を作り、主体を指す版を足す", async () => {
  const { rows } = await prepare()
  expect(await rows("organization_revisions")).toEqual([
    expect.objectContaining({
      id: company,
      revision: 1,
      name: "Example Holdings",
      aliases: ["Ex"],
      corporate_number: null,
      status: "active",
    }),
  ])
  const people = await rows("person_revisions")
  expect(people.map((row) => [row.id, row.name])).toEqual(
    [
      [individual, "Alex Example"],
      [contact, "Sam Example"],
      [silent, "Sam Example"],
    ].sort((a, b) => a[0]!.localeCompare(b[0]!)),
  )
  const parties = await rows("counterparty_catalog_revisions")
  expect(parties.map((row) => [row.id, row.revision, row.subject ?? null])).toEqual(
    [
      [company, 1, null],
      [company, 2, null],
      [company, 3, { type: "organization", id: company }],
      [individual, 1, null],
      [individual, 2, { type: "person", id: individual }],
    ].sort((a, b) => (a[0] as string).localeCompare(b[0] as string)),
  )
  const latest = parties.find((row) => row.id === company && row.revision === 3)
  expect(latest).toMatchObject({ name: "Example Holdings", expected_revision: 2 })
})

test("旧い担当者は名前やアドレスで寄せずに一人ずつ人物にし、連絡先と法人の取引先への所属に分ける", async () => {
  const { rows } = await prepare()
  const contacts = await rows("contact_revisions")
  expect(contacts.map((row) => [row.owner, row.channel, row.purpose])).toEqual(
    expect.arrayContaining([
      [
        { type: "person", person_id: contact },
        { type: "email", address: "you@example.com" },
        "work",
      ],
      [
        { type: "person", person_id: contact },
        { type: "phone", number: "+81-3-0000-0000" },
        "work",
      ],
    ]),
  )
  expect(contacts).toHaveLength(2)
  const affiliations = await rows("affiliation_revisions")
  expect(
    affiliations.map((row) => [
      row.person_id,
      row.organization_id,
      row.starts_on,
      row.ends_on,
      row.ending,
    ]),
  ).toEqual(
    expect.arrayContaining([
      [contact, company, "2026-01-01", "2026-04-01", { type: "unknown" }],
      [contact, company, "2026-04-01", null, null],
    ]),
  )
  expect(affiliations).toHaveLength(2)
  expect(affiliations.find((row) => row.starts_on === "2026-01-01")).toMatchObject({
    title: "Lead",
  })
})

test("旧い担当者の表は読むだけにし、権限は連絡先と取引先の両方を持つロールにだけ広げる", async () => {
  const { db, insert } = await prepare()
  await expect(insert("contact_catalog_revisions", contact, 2, {}).run()).rejects.toThrow(/retired/)
  const keys = await db
    .prepare(
      "SELECT permission_key FROM system_iam_role_permissions WHERE role_id=? ORDER BY permission_key",
    )
    .bind(role)
    .all<{ permission_key: string }>()
  expect(keys.results.map((row) => row.permission_key)).toEqual([
    "affiliation:read",
    "affiliation:write",
    "contact:read",
    "contact:write",
    "counterparty:read",
    "counterparty:write",
    "organization:read",
    "person:read",
    "person:write",
  ])
  const staging = await db
    .prepare("SELECT name FROM sqlite_master WHERE name LIKE 'migration_0046_%'")
    .all()
  expect(staging.results).toEqual([])
})
