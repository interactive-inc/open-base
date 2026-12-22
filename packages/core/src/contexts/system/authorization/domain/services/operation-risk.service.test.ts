import { describe, expect, test } from "vitest"
import type {
  OperationPrincipalKind,
  OperationRiskDeclaration,
  RiskLevel,
} from "@open-base/core/system/authorization/lib/access/operation-risk"
import { OperationRiskService } from "@open-base/core/system/authorization/domain/services/operation-risk.service"

const operationRiskService = new OperationRiskService()

const write = (level: RiskLevel, extra: Partial<OperationRiskDeclaration> = {}) => ({
  level,
  write: true,
  stepUp: false,
  approval: false,
  selfAuthenticating: false,
  decision: false,
  ...extra,
})

const plan = (
  declaration: OperationRiskDeclaration,
  principal: OperationPrincipalKind,
  entry: "session" | "public" | "machine" = "session",
) => operationRiskService.plan(declaration, principal, entry)

describe("planOperationControls", () => {
  test("低と中の書き込みは主体を制限せず、統制の記録を残さない", () => {
    for (const level of ["low", "medium"] as const) {
      for (const principal of [
        "human",
        "delegated_agent",
        "autonomous_agent",
        "service",
      ] as const) {
        expect(plan(write(level), principal)).toEqual({
          kind: "allowed",
          stepUp: false,
          approval: false,
          record: false,
        })
      }
    }
  })

  test("高は承認の宣言を渡し、実行の前後を記録する。自律のAIは実行できない", () => {
    const declaration = write("high", { approval: true })
    for (const principal of ["human", "delegated_agent", "service"] as const) {
      expect(plan(declaration, principal)).toEqual({
        kind: "allowed",
        stepUp: false,
        approval: true,
        record: true,
      })
    }
    expect(plan(declaration, "autonomous_agent")).toEqual({
      kind: "denied",
      reason: "agent_forbidden",
    })
  })

  test("重大は直前の再認証を求め、再認証できない機械の主体を拒否する", () => {
    for (const principal of ["human", "delegated_agent"] as const) {
      expect(plan(write("critical"), principal)).toEqual({
        kind: "allowed",
        stepUp: true,
        approval: false,
        record: true,
      })
    }
    expect(plan(write("critical"), "autonomous_agent")).toEqual({
      kind: "denied",
      reason: "agent_forbidden",
    })
    expect(plan(write("critical"), "service", "machine")).toEqual({
      kind: "denied",
      reason: "step_up_unavailable",
    })
  })

  test("段階より強い再認証の宣言は低でも再認証を求め、機械の主体には実行させない", () => {
    expect(plan(write("low", { stepUp: true }), "human")).toMatchObject({
      kind: "allowed",
      stepUp: true,
      record: false,
    })
    expect(plan(write("low", { stepUp: true }), "autonomous_agent")).toEqual({
      kind: "denied",
      reason: "step_up_unavailable",
    })
  })

  test("認証の前に到達できるのは public の入口だけで、重大は資格を検証する操作に限る", () => {
    expect(plan(write("low"), "anonymous", "session")).toEqual({
      kind: "denied",
      reason: "authentication_required",
    })
    expect(plan(write("critical"), "anonymous", "public")).toEqual({
      kind: "denied",
      reason: "step_up_unavailable",
    })
    expect(plan(write("critical", { selfAuthenticating: true }), "anonymous", "public")).toEqual({
      kind: "allowed",
      stepUp: false,
      approval: false,
      record: true,
    })
  })

  test("資格を検証する操作そのものはAIとサービスに実行させない", () => {
    const declaration = write("critical", { selfAuthenticating: true })
    expect(plan(declaration, "human")).toMatchObject({ kind: "allowed", stepUp: false })
    for (const principal of ["delegated_agent", "autonomous_agent", "service"] as const) {
      expect(plan(declaration, principal)).toEqual({
        kind: "denied",
        reason: "self_authentication_forbidden",
      })
    }
  })

  test("人の判断は主体で拒否せず、専用の画面への誘導を業務の入口に任せる", () => {
    expect(plan(write("high", { decision: true }), "autonomous_agent")).toEqual({
      kind: "allowed",
      stepUp: false,
      approval: false,
      record: true,
    })
  })

  test("読み取りは主体を制限せず、記録もしない", () => {
    expect(plan({ ...write("critical"), write: false }, "autonomous_agent")).toEqual({
      kind: "allowed",
      stepUp: false,
      approval: false,
      record: false,
    })
  })

  test("人の本人に限る操作は、読み取りも含めて人の本人のセッション以外を拒否する", () => {
    const read = { ...write("high"), write: false, humanOnly: true }
    for (const declaration of [read, write("critical", { humanOnly: true })]) {
      for (const principal of [
        "delegated_agent",
        "autonomous_agent",
        "service",
        "anonymous",
      ] as const) {
        expect(plan(declaration, principal, "session")).toEqual({
          kind: "denied",
          reason: "human_only",
        })
      }
    }
    expect(plan(read, "human")).toEqual({
      kind: "allowed",
      stepUp: false,
      approval: false,
      record: false,
    })
    expect(plan(write("critical", { humanOnly: true }), "human")).toMatchObject({
      kind: "allowed",
      stepUp: true,
    })
  })
})
