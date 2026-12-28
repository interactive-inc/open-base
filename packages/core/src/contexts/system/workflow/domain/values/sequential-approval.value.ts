type Props = Readonly<{ approvers: readonly string[] | undefined; completed: number }>

/** 順番に一人ずつ判断する申請。担当者の指定がなければ一段で判断する。 */
export class SequentialApprovalValue {
  readonly stage: number
  readonly stages: number
  readonly principal: string | undefined

  constructor(props: Props) {
    this.stage = props.completed + 1
    this.stages = props.approvers?.length || 1
    this.principal = props.approvers?.[props.completed]
    Object.freeze(this)
  }

  finishes(decision: "approved" | "rejected") {
    return decision === "rejected" || this.stage === this.stages
  }

  /** 期限を過ぎても実行と却下の記録は残す。時刻は同じ形式の UTC で渡す。 */
  static status(
    row: Readonly<{ decision: string | null; consumedAt: string | null; expiresAt: string }>,
    now: string,
  ) {
    if (row.consumedAt) {
      return "executed"
    }

    if (row.decision === "rejected") {
      return "rejected"
    }

    if (row.expiresAt <= now) {
      return "expired"
    }

    return row.decision ?? "pending"
  }
}
