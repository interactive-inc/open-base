/** 保存済みの判断段階から読んだ、票の数え方と現在の結果。 */
export type SystemDecisionTaskView = Readonly<{
  key: string
  round: number
  requiredApprovals: number
  requiredParticipants: number
  negativeDecisionRule: "any-reject" | "approval-impossible"
  delegationPolicy: "allowed" | "forbidden"
  returnPolicy: "allowed" | "forbidden"
  openedAt: Date
  dueAt: Date | null
  outcome: "pending" | "approved" | "rejected" | "returned" | "cancelled"
  closedAt: Date | null
}>
