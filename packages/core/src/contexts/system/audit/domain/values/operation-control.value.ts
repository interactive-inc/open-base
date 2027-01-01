/**
 * 操作の入口が当てた危険度と統制の一件の記録。業務の監査イベントとは要求IDで結び付く。
 *
 * - `authorized` は実行の前に、満たした統制と求める承認を残す。記録できなければ実行しない。
 * - `completed` と `failed` は実行の後の結果。業務が承認を確かめたかを残す。
 * - `denied` は共通の入口が拒否した要求。業務の更新を取り消しても消えない。
 *
 * 氏名、連絡先、検索語、本文は持たない。対象は経路の識別子だけを持つ。
 * 段階と主体の種類はSystemの認可が決め、監査はその値をそのまま残す（監査は認可に依存しない）。
 */
export type SystemOperationControlRecord = Readonly<{
  requestId: string
  phase: "authorized" | "denied" | "completed" | "failed"
  operation: string
  feature: string | null
  level: "low" | "medium" | "high" | "critical"
  principalKind: "anonymous" | "human" | "delegated_agent" | "autonomous_agent" | "service"
  actorAccountId: string | null
  stepUp: "verified" | "not_required" | "missing"
  approval: "not_required" | "required" | "verified" | "not_verified"
  reasonCode: string | null
  authorityJson?: string | null
  reasonPresence?: "provided" | "absent" | null
  status: number | null
  target: Readonly<Record<string, string>>
  recordedAt: Date
}>
