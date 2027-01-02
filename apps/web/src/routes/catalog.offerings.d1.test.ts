import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { employedApiFixture } from "@tests/employed-api"

const offerings = "catalog/offerings"

async function setup(permissions = ["offering:read", "offering:write"]) {
  const fixture = await employedApiFixture("/", "offering", permissions)
  const remove = (id: string, revision: number) =>
    fixture.call(
      `${offerings}/${id}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "DELETE",
    )
  /** 検査を通さずに参照する側の版を表へ直接書く。参照の確かめだけを見る。 */
  const refer = (table: string, snapshot: Record<string, unknown>) =>
    fixture.db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
        VALUES (?, 1, ?, 'raw', ?, '2027-01-01T00:00:00Z', ?)`,
      )
      .bind(
        snapshot.id,
        fixture.person.accountId,
        crypto.randomUUID(),
        JSON.stringify({ ...snapshot, expected_revision: 0 }),
      )
      .run()
  return { ...fixture, remove, refer }
}

function productOf() {
  return {
    id: crypto.randomUUID(),
    name: "Example",
    code: "UNIT",
    type: "product",
    expected_revision: 0,
    status: "active",
  }
}

test("商品・サービスは理由を省いて直せ、読んだ版で全ての版ごと消せる", async () => {
  const { call, db, remove } = await setup()
  const product = productOf()
  expect((await call(offerings, product)).status).toBe(200)
  expect(
    (await call(offerings, { ...product, status: "inactive", expected_revision: 1 })).status,
  ).toBe(200)
  const stale = await remove(product.id, 1)
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("offering_revision_conflict")
  const removed = await remove(product.id, 2)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: product.id, deleted_revisions: 2 })
  expect(await (await call(`${offerings}?id=${product.id}&history=true`)).json()).toMatchObject({
    data: [],
  })
  expect((await remove(product.id, 2)).status).toBe(404)
  expect(await countAuditEvents(db, "offering.record.deleted", product.id)).toBe(0)
})

test("コードの無い商品・サービスも名称で探せ、説明を残せる", async () => {
  const { call } = await setup()
  const { code, ...uncoded } = { ...productOf(), name: "Uncoded", description: "First\nSecond" }
  expect((await call(offerings, uncoded)).status).toBe(200)
  expect((await call(offerings, productOf())).status).toBe(200)
  const found = async (search: string) =>
    ((await (await call(`${offerings}?search=${search}`)).json()) as { data: { id: string }[] })
      .data
  const [record, ...others] = await found("uncoded")
  expect(others).toEqual([])
  expect(record).toMatchObject({ id: uncoded.id, description: "First\nSecond" })
  expect(record).not.toHaveProperty("code")
  expect((await found(code)).map(({ id }) => id)).not.toContain(uncoded.id)
  expect((await call(offerings, { ...uncoded, code, expected_revision: 1 })).status).toBe(200)
  expect((await found(code)).map(({ id }) => id)).toContain(uncoded.id)
})

test("見積と受注のどれかの版の明細が指す商品・サービスは消さない", async () => {
  const { call, db, remove, refer } = await setup()
  const line = (id: string) => ({ offering_id: id, offering_revision: 1, offering_name: "Example" })
  const quoted = productOf()
  const ordered = productOf()
  for (const product of [quoted, ordered]) {
    expect((await call(offerings, product)).status).toBe(200)
  }
  await refer("quotation_catalog_revisions", {
    id: crypto.randomUUID(),
    lines: [line(crypto.randomUUID()), line(quoted.id)],
  })
  await refer("order_catalog_revisions", {
    id: crypto.randomUUID(),
    agreement: {
      customer_id: crypto.randomUUID(),
      currency: "JPY",
      lines: [{ ...line(ordered.id), quantity: 1, unit_minor: 100, discount_minor: 0 }],
    },
    status: "draft",
  })
  for (const product of [quoted, ordered]) {
    const refused = await remove(product.id, 1)
    expect(refused.status).toBe(409)
    expect(await refused.text()).toContain("offering_referenced")
    expect(await countAuditEvents(db, "offering.record.deleted", product.id)).toBe(0)
  }
  const unreferenced = productOf()
  expect((await call(offerings, unreferenced)).status).toBe(200)
  expect((await remove(unreferenced.id, 1)).status).toBe(200)
})

test("商品・サービスの変更権限が無い人は消せない", async () => {
  const { remove } = await setup(["offering:read"])
  expect((await remove(crypto.randomUUID(), 1)).status).toBe(403)
})

test("プランと料金は件数で断らず、同じ通貨の期間の重なりを断る", async () => {
  const { call } = await setup()
  const prices = Array.from({ length: 120 }, (_, index) => ({
    currency: "JPY",
    amount_minor: index,
    starts_on: `${2000 + index}-01-01`,
    ends_on: `${2000 + index}-12-31`,
  }))
  const plans = Array.from({ length: 60 }, (_, index) => ({
    id: crypto.randomUUID(),
    name: `Plan ${index + 1}`,
    prices,
  }))
  const product = { ...productOf(), plans }
  expect((await call(offerings, product)).status).toBe(200)
  expect(await (await call(`${offerings}?id=${product.id}`)).json()).toMatchObject({
    data: [{ plans }],
  })
  const overlapping = { ...prices[60]!, starts_on: "2060-06-01" }
  const refused = await call(offerings, {
    ...productOf(),
    plans: [{ ...plans[0]!, prices: [...prices, overlapping] }],
  })
  expect(refused.status).toBe(400)
  expect(await refused.text()).toContain("invalid or overlapping prices")
})
