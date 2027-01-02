import { describe, expect, test } from "vitest"
import { operationRiskCatalog } from "@/api/http/risk/operation-risk.catalog"
import { resolveOperationRisk } from "@/api/http/risk/resolve-operation-risk"

const entries = operationRiskCatalog["POST /accounting/journals/entries"]
const periods = operationRiskCatalog["POST /accounting/journals/periods"]

describe("resolveOperationRisk", () => {
  test("開始済みの予定を変更・取消する承認を、承認案の照会と区別する", () => {
    const schedule = operationRiskCatalog["POST /attendance/schedules"]
    for (const action of ["plan", "cancel"]) {
      expect(
        resolveOperationRisk(schedule, "POST", { action, application_number: 2 }),
      ).toMatchObject({ level: "high", approval: true })
      expect(
        resolveOperationRisk(schedule, "POST", { action, preview_correction: true }),
      ).toMatchObject({ level: "medium", approval: false })
    }
    expect(resolveOperationRisk(schedule, "POST", { action: "apply" })).toMatchObject({
      level: "high",
      approval: true,
    })
  })

  test("契約の承認を使う変更だけを高にし、未設定の操作と承認案の照会を変えない", () => {
    const contract = operationRiskCatalog["POST /commerce/contracts"]
    for (const status of ["active", "terminated", "voided"]) {
      expect(
        resolveOperationRisk(contract, "POST", { status, application_number: 1 }),
      ).toMatchObject({ level: "high", approval: true })
      expect(resolveOperationRisk(contract, "POST", { status })).toMatchObject({
        level: "medium",
        approval: false,
      })
      expect(
        resolveOperationRisk(contract, "POST", { status, prepare_approval: true }),
      ).toMatchObject({ level: "medium", approval: false })
    }
  })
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
