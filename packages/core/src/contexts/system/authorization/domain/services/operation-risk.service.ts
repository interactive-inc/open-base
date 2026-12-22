import {
  type OperationControlPlan,
  type OperationEntry,
  type OperationPrincipalKind,
  type OperationRiskDeclaration,
  RISK_LEVELS,
} from "@open-base/core/system/authorization/lib/access/operation-risk"

export class OperationRiskService {
  private readonly atLeast = (
    level: OperationRiskDeclaration["level"],
    floor: OperationRiskDeclaration["level"],
  ) => RISK_LEVELS.indexOf(level) >= RISK_LEVELS.indexOf(floor)

  /** 人が直前に再認証できる主体。 */
  private readonly STEP_UP_CAPABLE = new Set<OperationPrincipalKind>(["human", "delegated_agent"])

  /**
   * 宣言した危険度と主体の種類から、操作の入口で当てる統制を決める。
   *
   * - 人の本人に限る操作は、読み取りも含めて人の本人のセッション以外を拒否する。
   * - それ以外の読むだけの操作は主体を制限しない。返す範囲と開示の監査は各業務が持つ。
   * - 認証の前に到達できるのは `public` の入口だけ。それ以外で主体が無ければ拒否する。
   * - 資格を検証する操作そのもの（サインイン、再認証、復旧）はAIに実行させない。
   * - 重大は直前の再認証を求める。機械の主体は再認証できないため拒否する。
   * - 自律のAIは高以上を実行しない。起案と照合だけを行い、確定は人が行う。
   * - 人の代理のAIは、人が直前に再認証した許可を渡したときだけ重大を実行できる。
   * - 人の判断は業務の入口が専用の画面からの要求に限り、それ以外には画面のURLを返すため、主体で拒否しない。
   */
  plan(
    declaration: OperationRiskDeclaration,
    principal: OperationPrincipalKind,
    entry: OperationEntry,
  ): OperationControlPlan {
    if (declaration.humanOnly === true && principal !== "human") {
      return { kind: "denied", reason: "human_only" }
    }

    if (!declaration.write) {
      return { kind: "allowed", stepUp: declaration.stepUp, approval: false, record: false }
    }

    if (principal === "anonymous" && entry !== "public") {
      return { kind: "denied", reason: "authentication_required" }
    }

    if (declaration.selfAuthenticating && principal !== "anonymous" && principal !== "human") {
      return { kind: "denied", reason: "self_authentication_forbidden" }
    }

    if (
      principal === "autonomous_agent" &&
      this.atLeast(declaration.level, "high") &&
      !declaration.decision
    ) {
      return { kind: "denied", reason: "agent_forbidden" }
    }

    const stepUp =
      declaration.stepUp || (declaration.level === "critical" && !declaration.selfAuthenticating)

    if (stepUp && !this.STEP_UP_CAPABLE.has(principal)) {
      return { kind: "denied", reason: "step_up_unavailable" }
    }

    return {
      kind: "allowed",
      stepUp,
      approval: declaration.approval,
      record: this.atLeast(declaration.level, "high"),
    }
  }
}
