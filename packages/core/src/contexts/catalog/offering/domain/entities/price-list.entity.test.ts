import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PriceListEntity } from "@open-base/core/catalog/offering/domain/entities/price-list.entity"
import { PriceListChangeValue } from "@open-base/core/catalog/offering/domain/values/price-list-change.value"
import { expect, test } from "vitest"

const change = (extra: Partial<ConstructorParameters<typeof PriceListChangeValue>[0]>) =>
  new PriceListChangeValue({
    id: "00000000-0000-4000-8000-00000000000a",
    expected_revision: 0,
    name: "Wholesale",
    status: "active",
    ...extra,
  })

test("価格表は名前と使うかどうかを直せ、読んだ版が最新でなければ断る", () => {
  const priceList = PriceListEntity.open(change({}))
  if (priceList instanceof ApplicationError) {
    throw priceList
  }
  expect(
    priceList.change(change({ expected_revision: 1, name: " Retail ", status: "inactive" })),
  ).toMatchObject({ revision: 2, version: { name: "Retail", status: "inactive" } })
  for (const refused of [
    PriceListEntity.open(change({ expected_revision: 1 })),
    priceList.change(change({})),
    priceList.change(change({ expected_revision: 1, id: "00000000-0000-4000-8000-00000000000b" })),
  ]) {
    expect(refused).toMatchObject({
      constructor: ConflictError,
      code: "price_list_revision_conflict",
    })
  }
})
