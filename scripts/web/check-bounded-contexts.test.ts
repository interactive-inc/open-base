import { describe, expect, test } from "vitest"
import {
  collectBoundaryViolations,
  inspectFile,
  inspectRegistry,
  readMembership,
} from "./check-bounded-contexts"

const core = "@open-base" + "/core/"
const { membership } = readMembership(
  [
    { path: "sales.md", text: "contexts: sales/quotation, sales/order" },
    { path: "catalog.md", text: "contexts: catalog/offering" },
  ],
  ["sales/quotation", "sales/order", "catalog/offering"],
)
const inspect = (target: string, registered: Record<string, string[]>) =>
  inspectFile(
    { path: "sales/order/application/record-order.ts", text: `import "${core}${target}"` },
    membership,
    registered,
    new Set(),
  )

describe("境界の間の依存", () => {
  test("今のコードと境界の地図が登録に合う", () => {
    expect(collectBoundaryViolations()).toEqual([])
  })

  test("集約が二つの境界に属するか、どこにも属さなければ断る", () => {
    const documents = [
      { path: "a.md", text: "contexts: a/one" },
      { path: "b.md", text: "contexts: a/one, b/gone" },
    ]
    expect(readMembership(documents, ["a/one", "a/two"]).errors).toEqual([
      "a/one が二つの境界に属しています",
      "a/one は、境界 b のフォルダにありません",
      "b: b/gone という集約はありません",
      "a/two がどの境界にも属していません",
    ])
  })

  test("同じ境界の中は自由に使え、外は公開の操作と言葉だけを使える", () => {
    const registered = { catalog: [], sales: ["catalog"] }
    expect(inspect("sales/quotation/domain/services/total.service", registered)).toEqual([])
    expect(inspect("catalog/offering/domain/values/price.value", registered)).toEqual([])
    expect(inspect("catalog/offering/interface/queries/read-price", registered)).toEqual([])
    for (const inner of [
      "domain/services/price.service",
      "domain/entities/offering.entity",
      "application/record",
    ]) {
      expect(inspect(`catalog/offering/${inner}`, registered)).toHaveLength(1)
    }
  })

  test("登録の無い依存と、循環する登録を断る", () => {
    expect(inspect("catalog/offering/interface/queries/read-price", { sales: [] })).toHaveLength(1)
    expect(inspectRegistry({ catalog: ["sales"], sales: ["catalog"] }, membership)).toEqual([
      "catalog → sales は、並びに逆らう依存です",
    ])
  })
})
