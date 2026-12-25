import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { employedApiFixture } from "@tests/employed-api"

const path = "catalog/price-lists"

async function setup(permissions = ["offering:read", "offering:write"], features = "offering") {
  const fixture = await employedApiFixture("/", features, permissions)
  const remove = (id: string, revision: number) =>
    fixture.call(
      `${path}/${id}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "DELETE",
    )
  return { ...fixture, remove }
}

const priceListOf = (extra: object = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Wholesale",
  status: "active",
  ...extra,
})

/** 一つのプランに、価格表の料金を持つ商品。 */
const productOf = (priceListId: string) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example service",
  code: "SVC",
  type: "service",
  status: "active",
  plans: [
    {
      id: crypto.randomUUID(),
      name: "Standard",
      prices: [
        {
          currency: "JPY",
          price_list_id: priceListId,
          amount_minor: 100,
          starts_on: "2026-01-01",
          ends_on: null,
        },
      ],
    },
  ],
})

test("価格表を登録して直し、読んだ版で全ての版ごと消せ、ログを残さない", async () => {
  const { call, db, remove } = await setup()
  const priceList = priceListOf({ reason: "Start wholesale" })
  const key = crypto.randomUUID()
  for (let attempt = 0; attempt < 2; attempt += 1) {
    expect(await (await call(path, priceList, key)).json()).toEqual({
      id: priceList.id,
      revision: 1,
    })
  }
  const reused = await call(path, { ...priceList, name: "Retail" }, key)
  expect(reused.status).toBe(409)
  expect(await reused.text()).toContain("idempotency_key_reused")
  // 同じ版を読んだ二人が同時に直すと、一人だけが通る。
  const edits = await Promise.all(
    ["Wholesale A", "Wholesale B"].map((name) =>
      call(path, { id: priceList.id, expected_revision: 1, name, status: "inactive" }),
    ),
  )
  expect(edits.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  const stale = await call(path, { ...priceList, name: "Late" })
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("price_list_revision_conflict")
  expect(await (await call(`${path}?search=wholesale`)).json()).toMatchObject({
    data: [{ id: priceList.id, revision: 2, status: "inactive" }],
    next_offset: null,
  })
  expect(await (await call(`${path}?id=${priceList.id}&history=true`)).json()).toMatchObject({
    data: [{ revision: 2 }, { revision: 1, name: "Wholesale", reason: "Start wholesale" }],
  })
  const outdated = await remove(priceList.id, 1)
  expect(outdated.status).toBe(409)
  expect(await outdated.text()).toContain("price_list_revision_conflict")
  expect(await (await remove(priceList.id, 2)).json()).toEqual({
    id: priceList.id,
    deleted_revisions: 2,
  })
  const again = await remove(priceList.id, 2)
  expect(again.status).toBe(404)
  expect(await again.text()).toContain("price_list_not_found")
  expect(await countAuditEvents(db, "price_list.record.saved", priceList.id)).toBe(0)
  expect(await countAuditEvents(db, "price_list.record.deleted", priceList.id)).toBe(0)
})

test("価格表は、商品の参照権限で読み、変更権限で書いて消し、機能が無効なら使えない", async () => {
  const reader = await setup(["offering:read"])
  expect((await reader.call(path)).status).toBe(200)
  expect((await reader.call(path, priceListOf())).status).toBe(403)
  expect((await reader.remove(crypto.randomUUID(), 1)).status).toBe(403)
  const writer = await setup(["offering:write"])
  expect((await writer.call(path)).status).toBe(403)
  const disabled = await setup(undefined, "quotation")
  expect((await disabled.call(path)).status).toBe(404)
})

test("名前の無い価格表、知らない状態、余分な項目は断る", async () => {
  const { call } = await setup()
  for (const invalid of [{ name: " " }, { status: "draft" }, { currency: "JPY" }]) {
    expect((await call(path, priceListOf(invalid))).status).toBe(400)
  }
})

test("商品の料金は記録のある価格表だけを指せ、指したことのある価格表は消えない", async () => {
  const { call, remove } = await setup()
  const priceList = priceListOf()
  const product = productOf(priceList.id)
  const unknown = await call("catalog/offerings", product)
  expect(unknown.status).toBe(409)
  expect(await unknown.text()).toContain("offering_price_list_unavailable")
  expect((await call(path, priceList)).status).toBe(200)
  expect((await call("catalog/offerings", product)).status).toBe(200)
  // 使わなくなった価格表の料金が残っていても、商品のほかの項目は直せる。
  expect(
    (await call(path, { ...priceList, expected_revision: 1, status: "inactive" })).status,
  ).toBe(200)
  expect(
    (await call("catalog/offerings", { ...product, expected_revision: 1, name: "Renamed" })).status,
  ).toBe(200)
  // 今の版から料金を外しても、前の版が指している。
  expect(
    (await call("catalog/offerings", { ...product, expected_revision: 2, plans: [] })).status,
  ).toBe(200)
  const referenced = await remove(priceList.id, 2)
  expect(referenced.status).toBe(409)
  expect(await referenced.text()).toContain("price_list_referenced")
  expect(
    (
      await call(
        `catalog/offerings/${product.id}?expected_revision=3`,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        {},
        "DELETE",
      )
    ).status,
  ).toBe(200)
  expect((await remove(priceList.id, 2)).status).toBe(200)
})
