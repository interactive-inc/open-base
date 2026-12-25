import { describe, expect, test } from "vitest"
import {
  type CheckedOperationRiskEntry,
  collectOperationRiskViolations,
  inspectOperationRisk,
  inspectUnloggedStorages,
  type OperationRiskInput,
} from "./check-operation-risk"

const base = (overrides: Partial<OperationRiskInput> = {}): OperationRiskInput => ({
  catalog: {
    "GET /example/items": { feature: "example", level: "low" },
    "POST /example/items": { feature: "example", level: "medium" },
  },
  operations: { "GET /example/items": "permission", "POST /example/items": "permission" },
  featureSlugs: ["example"],
  features: new Map([["example", "medium"]]),
  handlers: new Map(),
  approvalApplications: ["RecordExample"],
  ...overrides,
})

const reasons = (input: OperationRiskInput) =>
  inspectOperationRisk(input).map((violation) => `${violation.operation}: ${violation.reason}`)

describe("操作の危険度の宣言", () => {
  test("公開するすべての操作が宣言を持ち、機能文書と route の統制に一致する", () => {
    expect(collectOperationRiskViolations()).toEqual([])
  })

  test("矛盾の無い入力は通る", () => {
    expect(reasons(base())).toEqual([])
  })

  test("宣言の無い操作と、公開していない操作の宣言を失敗にする", () => {
    const input = base({
      operations: {
        "GET /example/items": "permission",
        "POST /example/items": "permission",
        "DELETE /example/items": "permission",
      },
      catalog: {
        ...base().catalog,
        "PUT /example/gone": { feature: "example", level: "low" },
      },
    })
    expect(reasons(input)).toEqual([
      "DELETE /example/items: 危険度の宣言がありません",
      "PUT /example/gone: 公開していない操作を宣言しています",
    ])
  })

  test("宣言した最も高い段階が機能文書の危険度と違えば失敗にする", () => {
    expect(reasons(base({ features: new Map([["example", "high"]]) }))).toEqual([
      "example: 宣言した操作の最も高い段階（中）が機能文書の危険度（高）と一致しません",
    ])
    const raised: CheckedOperationRiskEntry = {
      feature: "example",
      level: "medium",
      variants: [{ match: { "change.type": ["closed"] }, level: "critical" }],
    }
    expect(
      reasons(base({ catalog: { ...base().catalog, "POST /example/items": raised } })),
    ).toEqual(["example: 宣言した操作の最も高い段階（重大）が機能文書の危険度（中）と一致しません"])
  })

  test("機能の一覧が機能文書と違えば失敗にする", () => {
    expect(reasons(base({ featureSlugs: ["example", "missing"] }))).toEqual([
      "featureSlugs: 機能の一覧が .docs/features の slug と一致しません",
    ])
  })

  test("route の再認証と宣言の不一致、route の中の再認証を失敗にする", () => {
    const handlers = new Map([
      ["POST /example/items", "verifyBearer, requireSystemStepUp, async (c) => {}"],
      ["GET /example/items", "async (c) => { await verifySystemStepUp(c) }"],
    ])
    expect(reasons(base({ handlers }))).toEqual([
      "GET /example/items: route の中で再認証を確かめず、宣言の variants で共通の入口に任せます",
      "POST /example/items: route は再認証を求めますが、宣言が再認証を求めていません",
    ])
  })

  test.each([
    "await new RecordExample(store).execute(command)",
    "const service = new RecordExample(store); await service.execute(command)",
  ])("承認を確かめる処理の呼び出しと承認の宣言の不一致を失敗にする %s", (body) => {
    const handlers = new Map([["POST /example/items", body]])
    expect(reasons(base({ handlers }))).toEqual([
      "POST /example/items: Systemの承認を確かめる処理を呼びますが、宣言が承認を求めていません",
    ])
    const approved: CheckedOperationRiskEntry = {
      feature: "example",
      level: "medium",
      variants: [{ match: { "change.type": ["approved"] }, level: "medium", approval: true }],
    }
    expect(
      reasons(
        base({
          catalog: { ...base().catalog, "POST /example/items": approved },
          handlers: new Map([["POST /example/items", "new RecordExample(store)"]]),
        }),
      ),
    ).toEqual([
      "POST /example/items: 承認を宣言していますが、route は承認を確かめる処理を呼びません",
    ])
  })

  test("別スコープの同名変数を承認処理と誤認しない", () => {
    const handlers = new Map([
      [
        "POST /example/items",
        "const service = new RecordExample(store); async function run(service) { await service.execute(command) }",
      ],
    ])
    expect(reasons(base({ handlers }))).toEqual([])
  })

  test("人の判断の宣言と route の画面への誘導の不一致を失敗にする", () => {
    const handlers = new Map([
      ["POST /example/items", 'requireBrowserDecision(c, "application", id)'],
    ])
    expect(reasons(base({ handlers }))).toEqual([
      "POST /example/items: 人の判断の宣言と route の requireBrowserDecision が一致しません",
    ])
  })

  test("認証の前の重大の書き込みと、機能に属さない書き込みを失敗にする", () => {
    const input = base({
      catalog: {
        "GET /example/items": { feature: null, level: "low" },
        "POST /example/items": { feature: null, level: "critical" },
      },
      operations: { "GET /example/items": "public", "POST /example/items": "public" },
      features: new Map([["example", "medium"]]),
    })
    expect(reasons(input)).toEqual([
      "POST /example/items: 書き込みは機能に属します",
      "POST /example/items: 認証の前に到達する重大の書き込みは資格を検証する操作に限ります",
    ])
  })
})

test("監査に残さない台帳と、今の行だけを書き換える表は、危険度が低い業務だけに許す", () => {
  const unlogged = [
    "const storage = { table: rows, target: null }",
    "sql`UPDATE ${rows} SET updated_by_account_id = ${access.accountId}`",
    "database.insert(rows).values({ updatedByAccountId: access.accountId })",
  ]
  const low = "asset/booking/infrastructure/repositories/booking.repository.ts"
  const medium = "accounting/invoice/infrastructure/repositories/invoice.repository.ts"
  const inspect = (file: string, source: string) =>
    inspectUnloggedStorages(new Map([[file, source]]), new Set(["asset/booking"]))

  for (const source of unlogged) {
    expect(inspect(low, source), source).toEqual([])
    expect(inspect(medium, source), source).toMatchObject([{ operation: medium }])
  }
  expect(inspect(medium, `${unlogged[1]}; access.audit({ action })`)).toEqual([])
  expect(inspect(medium, "const storage = { table: rows, target: 'invoice' }")).toEqual([])
})
