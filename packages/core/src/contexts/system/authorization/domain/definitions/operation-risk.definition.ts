/**
 * 誤ったときの影響の大きさ。`.docs/features/system/risk-levels.md` の低、中、高、重大に対応する。
 * 統制は下の段階のものをすべて含むため、順序に意味がある。
 */
export const RISK_LEVELS = ["low", "medium", "high", "critical"] as const

export type RiskLevel = (typeof RISK_LEVELS)[number]

/** 機能文書の Front Matter の `risk` に書く名前。 */
export const RISK_LEVEL_LABELS = {
  low: "低",
  medium: "中",
  high: "高",
  critical: "重大",
} as const satisfies Record<RiskLevel, string>

/**
 * 認証結果から決めた実行主体の種類。自然言語の申告やツールの引数からは決めない。
 *
 * - `anonymous` は認証の前に到達する入口の要求。
 * - `human` は人のサインインのセッションで、MCPを経由しない要求。
 * - `delegated_agent` は人のセッションでリモートMCPか自動接続を経由した、人の代理のAI。
 * - `autonomous_agent` は機械用資格情報で動くAIエージェント。
 * - `service` は機械用資格情報で動くサービスと外部接続で、AIとして扱わない。
 */
export const OPERATION_PRINCIPAL_KINDS = [
  "anonymous",
  "human",
  "delegated_agent",
  "autonomous_agent",
  "service",
] as const

export type OperationPrincipalKind = (typeof OPERATION_PRINCIPAL_KINDS)[number]

/** 操作の入口の認証。route の `@authorization` の宣言から決まる。 */
export type OperationEntry = "session" | "public" | "machine"

/** 一つの要求に当てる、宣言から決まった危険度と統制。 */
export type OperationRiskDeclaration = Readonly<{
  level: RiskLevel
  /** 状態を変える操作か。読むだけの操作は主体の制限と統制の記録を持たない。 */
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
  humanOnly?: boolean
}>

export type OperationDenialReason =
  | "authentication_required"
  | "human_only"
  | "agent_forbidden"
  | "step_up_unavailable"
  | "self_authentication_forbidden"

/** 共通の入口が要求に当てる統制。拒否のときは理由だけを返す。 */
export type OperationControlPlan =
  | Readonly<{
      kind: "allowed"
      stepUp: boolean
      approval: boolean
      /** 実行の前と後に統制の記録を残す。 */
      record: boolean
    }>
  | Readonly<{ kind: "denied"; reason: OperationDenialReason }>
