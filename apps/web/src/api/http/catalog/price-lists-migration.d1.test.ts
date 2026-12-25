import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const names = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const migrationName = names.find((name) => name.endsWith("_price_lists.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
const migration = readFileSync(join(directory, migrationName), "utf8")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const price = { currency: "JPY", amount_minor: 100, starts_on: "2026-01-01", ends_on: null }
const offering = {
  id: crypto.randomUUID(),
  name: "Example service",
  code: "SVC",
  type: "service",
  status: "active",
  plans: [{ id: crypto.randomUUID(), name: "Standard", prices: [price] }],
}

/** 移行の前の表に、プランの無い版と料金のある版を持つ商品を入れ、移行を流したDBと、前後の行を返す。 */
async function prepare() {
  const db = await createLocalD1Database({ schema: prior })
  const append = (table: string, id: string, revision: number, content: object) =>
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
        JSON.stringify({ id, expected_revision: revision - 1, ...content }),
      )
      .run()
  const rows = async () =>
    (
      await db
        .prepare("SELECT * FROM offering_catalog_revisions ORDER BY record_id, revision")
        .all()
    ).results
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  const { id, plans, ...unpriced } = offering
  await append("offering_catalog_revisions", id, 1, unpriced)
  await append("offering_catalog_revisions", id, 2, { ...unpriced, plans })
  const before = await rows()
  await execSql(db, migration)

  return { db, append, before, after: await rows() }
}

test("前の商品の版を一つも変えずに価格表の表を足し、標準価格のある版をそのまま読める", async () => {
  const { db, before, after } = await prepare()
  expect(before).toHaveLength(2)
  expect(after).toEqual(before)
  const context = withRevisionAccess(createContext(db), {
    guards: [],
    accountId: account,
    requestId: crypto.randomUUID(),
    now: new Date("2026-04-01T00:00:00.000Z"),
    disclose: async () => {},
    audit: () => [],
  })
  const { latest } = await new OfferingRepository(context).load(offering.id, crypto.randomUUID())
  expect(latest).toMatchObject({ revision: 2, version: { plans: offering.plans } })
})

test("価格表の版は連番で足して書き換えられず、商品のどれかの版の料金が指す間は消せない", async () => {
  const { db, append } = await prepare()
  const id = crypto.randomUUID()
  const save = (revision: number) =>
    append("price_list_revisions", id, revision, { name: "Wholesale", status: "active" })
  const remove = () =>
    db.prepare("DELETE FROM price_list_revisions WHERE record_id = ?").bind(id).run()
  await expect(save(2)).rejects.toThrow(/catalog_revision_conflict/)
  await save(1)
  await save(2)
  await expect(
    db.prepare("UPDATE price_list_revisions SET request_id = 'changed'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)

  const prices = [price, { ...price, price_list_id: id }]
  await append("offering_catalog_revisions", offering.id, 3, {
    ...offering,
    plans: [{ ...offering.plans[0]!, prices }],
  })
  await append("offering_catalog_revisions", offering.id, 4, offering)
  await expect(remove()).rejects.toThrow(/catalog_revision_retained:price_list_referenced/)
  await db
    .prepare("DELETE FROM offering_catalog_revisions WHERE record_id = ?")
    .bind(offering.id)
    .run()
  await remove()
  expect(await db.prepare("SELECT 1 FROM price_list_revisions").first()).toBeNull()
})
