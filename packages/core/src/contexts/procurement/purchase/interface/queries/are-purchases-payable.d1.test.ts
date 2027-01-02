import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ArePurchasesPayable } from "@open-base/core/procurement/purchase/interface/queries/are-purchases-payable"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

test("発注した後で、取り消しておらず、支払の記録の無い、同じ取引先の購買だけを払える", async () => {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const counterpartyId = crypto.randomUUID()

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  /** 購買の版を順に足し、購買の識別子を返す。 */
  const record = async (...versions: { status: string; payment?: object; supplier?: string }[]) => {
    const id = crypto.randomUUID()
    for (const [index, version] of versions.entries()) {
      await db
        .prepare(
          "INSERT INTO purchase_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,?,?,?,?,?,?)",
        )
        .bind(
          id,
          index + 1,
          accountId,
          crypto.randomUUID(),
          crypto.randomUUID(),
          "2027-04-01T00:00:00.000Z",
          JSON.stringify({
            id,
            expected_revision: index,
            counterparty_id: version.supplier ?? counterpartyId,
            status: version.status,
            payment: version.payment ?? null,
          }),
        )
        .run()
    }
    return id
  }

  const query = new ArePurchasesPayable(createContext(db))
  const arePayable = (...ids: string[]) => query.execute({ ids, counterpartyId })

  const requested = { status: "requested" }
  const ordered = { status: "ordered" }
  const payable = await Promise.all(
    ["ordered", "received", "redo", "accepted"].map((status) => record(requested, { status })),
  )
  expect(await arePayable(...payable)).toBe(true)
  expect(await arePayable()).toBe(true)

  for (const id of [
    await record(requested),
    await record(requested, ordered, { status: "cancelled" }),
    await record(requested, ordered, { status: "accepted", payment: { amount_minor: 1 } }),
    await record({ ...ordered, supplier: crypto.randomUUID() }),
    crypto.randomUUID(),
  ]) {
    expect(await arePayable(id)).toBe(false)
    // 一つでも払えなければ、まとめて断る。
    expect(await arePayable(...payable, id)).toBe(false)
  }
})
