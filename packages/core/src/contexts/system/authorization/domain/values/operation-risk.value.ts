import type { OperationPrincipalValue } from "@open-base/core/system/authorization/domain/values/operation-principal.value"
import { RiskLevelValue } from "@open-base/core/system/authorization/domain/values/risk-level.value"

type Props = Readonly<{
  level: RiskLevelValue["name"]
  /** 状態を変える操作か。読み取りは本人専用の指定と閲覧記録の設定に従う。 */
  write: boolean
  /** 段階が求めるより強い統制として、直前の再認証を求める。 */
  stepUp: boolean
  /** Systemの申請と判断の承認を、業務が同じ保存の単位で確かめる。 */
  approval: boolean
  /** 操作そのものが資格情報を検証する。重大でも再認証の代わりに操作の検証を使う。 */
  selfAuthenticating: boolean
  /**
   * 人の判断（承認、却下、差し戻し）。業務の入口が専用の画面からの要求だけを記録し、
   * それ以外の主体には記録せずに画面のURLを返すため、共通の入口では主体で拒否しない。
   */
  decision: boolean
  /**
   * 人の本人のセッションだけが行える操作。読み取りも含め、人の代理のAI、自律のAI、他のサービス、匿名の主体を拒否する。
   * 権限やロールでは緩められない。
   */
  humanOnly: boolean
}>

type Request = Readonly<{
  /**
   * 認証結果から決めた実行主体の種類。自然言語の申告やツールの引数からは決めない。
   *
   * - `anonymous` は認証の前に到達する入口の要求。
   * - `human` は人のサインインのセッションで、MCPを経由しない要求。
   * - `delegated_agent` は人のセッションでリモートMCPか自動接続を経由した、人の代理のAI。
   * - `autonomous_agent` は機械用資格情報で動くAIエージェント。
   * - `service` は機械用資格情報で動くサービスと外部接続で、AIとして扱わない。
   */
  principal: OperationPrincipalValue["kind"]
  /** 操作の入口の認証。route の `@authorization` の宣言から決まる。 */
  entry: "session" | "public" | "machine"
  recordReadsFrom?: string
}>

/** 共通の入口が要求に当てる統制。拒否のときは理由だけを返す。 */
type ControlPlan =
  | Readonly<{
      kind: "allowed"
      stepUp: boolean
      approval: boolean
      /** 実行の前と後に統制の記録を残す。 */
      record: boolean
    }>
  | Readonly<{
      kind: "denied"
      reason:
        | "authentication_required"
        | "human_only"
        | "agent_forbidden"
        | "step_up_unavailable"
        | "self_authentication_forbidden"
    }>

/** 一つの要求に当てる、宣言から決まった危険度と統制。 */
export class OperationRiskValue {
  readonly level
  readonly write
  readonly stepUp
  readonly approval
  readonly selfAuthenticating
  readonly decision
  readonly humanOnly

  constructor(props: Props) {
    this.level = props.level
    this.write = props.write
    this.stepUp = props.stepUp
    this.approval = props.approval
    this.selfAuthenticating = props.selfAuthenticating
    this.decision = props.decision
    this.humanOnly = props.humanOnly
    Object.freeze(this)
  }

  /**
   * 主体の種類から、操作の入口で当てる統制を決める。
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
  plan(request: Request): ControlPlan {
    if (this.humanOnly && request.principal !== "human") {
      return { kind: "denied", reason: "human_only" }
    }

    if (!this.write) {
      const floor = request.recordReadsFrom

      // 指定が不正な場合も記録を省略しない。公開の読み取りは除く。
      const record =
        request.principal !== "anonymous" &&
        floor !== undefined &&
        (floor === "low" ||
          (floor !== "medium" && floor !== "high" && floor !== "critical") ||
          new RiskLevelValue({ name: this.level }).isAtLeast(floor))

      return { kind: "allowed", stepUp: this.stepUp, approval: false, record }
    }

    if (request.principal === "anonymous" && request.entry !== "public") {
      return { kind: "denied", reason: "authentication_required" }
    }

    if (
      this.selfAuthenticating &&
      request.principal !== "anonymous" &&
      request.principal !== "human"
    ) {
      return { kind: "denied", reason: "self_authentication_forbidden" }
    }

    const isHighRisk = new RiskLevelValue({ name: this.level }).isAtLeast("high")

    if (request.principal === "autonomous_agent" && isHighRisk && !this.decision) {
      return { kind: "denied", reason: "agent_forbidden" }
    }

    const stepUp = this.stepUp || (this.level === "critical" && !this.selfAuthenticating)

    // 直前に再認証できるのは、人の本人と、人が立ち会う代理のAIだけ。
    if (stepUp && request.principal !== "human" && request.principal !== "delegated_agent") {
      return { kind: "denied", reason: "step_up_unavailable" }
    }

    return { kind: "allowed", stepUp, approval: this.approval, record: isHighRisk }
  }

  /** 検証された入力から有無だけを数える。内容の妥当性は各業務が確かめる。 */
  changeReasonPresence(body: unknown): "provided" | "absent" | null {
    if (
      !this.write ||
      this.selfAuthenticating ||
      (this.level !== "high" && this.level !== "critical") ||
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return null
    }

    const sources = [body, "change" in body ? body.change : null]

    return sources.some(
      (value) =>
        value !== null &&
        typeof value === "object" &&
        "reason" in value &&
        typeof value.reason === "string" &&
        value.reason.trim().length > 0,
    )
      ? "provided"
      : "absent"
  }
}
