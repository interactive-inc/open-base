type Holder = Readonly<{ accountId: string; runId: string }>
type Props = Holder & Readonly<{ generationId: string | null; expiresAt: string }>
type Claim = Holder &
  Readonly<{
    current: WorkLeaseValue | null
    /** 空きは undefined、世代を記録していない既存の枠は null。 */
    expectedGenerationId: string | null | undefined
    generationId: string
    assignees: readonly Readonly<{ accountId: string }>[]
    open: boolean
    dependenciesSettled: boolean
    at: Date
    durationMs: number
  }>

/** 一つの作業で同時に一つだけ有効な実行枠。保存側も取得時の世代と着手条件を更新と同時に照合する。 */
export class WorkLeaseValue {
  readonly accountId: string
  readonly runId: string
  readonly generationId: string | null
  readonly expiresAt: string

  constructor(props: Props) {
    if (
      !props.accountId ||
      !props.runId ||
      (props.generationId !== null && !props.generationId) ||
      !Number.isFinite(Date.parse(props.expiresAt))
    ) {
      throw new RangeError("invalid_work_lease")
    }

    this.accountId = props.accountId
    this.runId = props.runId
    this.generationId = props.generationId
    this.expiresAt = props.expiresAt
    Object.freeze(this)
  }

  /** 同じ実行の延長は時計が戻っても短縮しない。別の実行への交代は期限ちょうどから。 */
  static claim(props: Claim): WorkLeaseValue | null {
    if (
      !props.open ||
      !props.dependenciesSettled ||
      !props.assignees.some((assignee) => assignee.accountId === props.accountId) ||
      props.expectedGenerationId !== props.current?.generationId ||
      !props.generationId ||
      props.generationId === props.expectedGenerationId ||
      !props.accountId ||
      !props.runId ||
      !Number.isSafeInteger(props.durationMs) ||
      props.durationMs < 1
    ) {
      return null
    }

    const now = props.at.getTime()
    const deadline = new Date(now + props.durationMs)

    if (!Number.isFinite(deadline.getTime())) {
      return null
    }

    let expiresAt = deadline.toISOString()

    if (props.current !== null) {
      const prior = Date.parse(props.current.expiresAt)

      if (prior > now && !props.current.isHeldBy(props.accountId, props.runId)) {
        return null
      }

      if (prior > deadline.getTime()) {
        expiresAt = props.current.expiresAt
      }
    }

    return new WorkLeaseValue({
      accountId: props.accountId,
      runId: props.runId,
      generationId: props.generationId,
      expiresAt,
    })
  }

  isHeldBy(accountId: string, runId: string): boolean {
    return this.accountId === accountId && this.runId === runId
  }

  /** 延長前に送られた解除で新しい枠を失わない。 */
  release(
    props: Holder & Readonly<{ expectedGenerationId: string | null }>,
  ): WorkLeaseValue | null {
    return this.isHeldBy(props.accountId, props.runId) &&
      this.generationId === props.expectedGenerationId
      ? null
      : this
  }
}
