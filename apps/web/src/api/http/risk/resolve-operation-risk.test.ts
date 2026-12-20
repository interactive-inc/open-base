import { describe, expect, test } from "vitest"
import { operationRiskCatalog } from "@/api/http/risk/operation-risk.catalog"
import { resolveOperationRisk } from "@/api/http/risk/resolve-operation-risk"

const entries = operationRiskCatalog["POST /accounting/journals/entries"]
const periods = operationRiskCatalog["POST /accounting/journals/periods"]

describe("resolveOperationRisk", () => {
  test("下書きは宣言した段階のままで、承認も再認証も求めない", () => {
    expect(
      resolveOperationRisk(entries, "POST", { change: { type: "drafted" }, corrects: null }),
    ).toEqual({
      level: "medium",
      write: true,
      stepUp: false,
      approval: false,
      selfAuthenticating: false,
      decision: false,
      humanOnly: false,
    })
  })

  test("本文の値で段階を上げ、一致した中で最も高い段階を当てる", () => {
    expect(
      resolveOperationRisk(entries, "POST", { change: { type: "posted" }, corrects: null }),
    ).toMatchObject({ level: "high", approval: true })
    expect(
      resolveOperationRisk(entries, "POST", {
        change: { type: "posted" },
        corrects: { kind: "reversal" },
      }),
    ).toMatchObject({ level: "critical", approval: true })
    expect(resolveOperationRisk(periods, "POST", { change: { type: "closed" } })).toMatchObject({
      level: "critical",
      approval: true,
    })
  })

  test("本文を評価できなければ、宣言した中で最も高い段階に倒す", () => {
    expect(resolveOperationRisk(entries, "POST", undefined)).toMatchObject({
      level: "critical",
      approval: true,
    })
  })

  test("GET と、状態を変えない POST は読み取りとして扱う", () => {
    expect(
      resolveOperationRisk(operationRiskCatalog["GET /system/audit-events"], "GET", undefined),
    ).toMatchObject({ write: false })
    expect(
      resolveOperationRisk(
        operationRiskCatalog["POST /company/audit-event-exports"],
        "POST",
        undefined,
      ),
    ).toMatchObject({ level: "high", write: false })
  })
})
