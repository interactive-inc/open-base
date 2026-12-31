type Props = Readonly<{
  scheduledGraceMs: number
  minimumWindowMs: number
  intervals: number
  heartbeatGraceMs: number
}>

type Report = Readonly<{ stoppedAt?: string | null }> &
  (
    | Readonly<{ nextReportAt: string }>
    | Readonly<{
        nextReportAt: string | null
        lastHeartbeatAt: string
        heartbeatIntervalSeconds: number | null
      }>
  )

/** 端末やプロセスごとに、応答が途絶えたと判断する期限を決める。 */
export class AgentHeartbeatPolicyValue {
  private readonly scheduledGraceMs: number
  private readonly minimumWindowMs: number
  private readonly intervals: number
  private readonly heartbeatGraceMs: number

  constructor(props: Props) {
    if (
      !Number.isSafeInteger(props.intervals) ||
      props.intervals < 1 ||
      !Number.isSafeInteger(props.minimumWindowMs) ||
      props.minimumWindowMs < 1 ||
      !Number.isSafeInteger(props.scheduledGraceMs) ||
      props.scheduledGraceMs < 0 ||
      !Number.isSafeInteger(props.heartbeatGraceMs) ||
      props.heartbeatGraceMs < 0
    ) {
      throw new RangeError("invalid_heartbeat_policy")
    }

    this.scheduledGraceMs = props.scheduledGraceMs
    this.minimumWindowMs = props.minimumWindowMs
    this.intervals = props.intervals
    this.heartbeatGraceMs = props.heartbeatGraceMs

    Object.freeze(this)
  }

  /** 一覧で、期限を迎えていない報告を読み落とさないための幅。 */
  maximumWindowMs(
    limits: Readonly<{ scheduledDelayMs: number; heartbeatIntervalSeconds: number }>,
  ): number {
    const scheduled = limits.scheduledDelayMs + this.scheduledGraceMs

    if (!Number.isSafeInteger(scheduled) || limits.scheduledDelayMs < 0) {
      throw new RangeError("invalid_scheduled_delay")
    }

    return Math.max(scheduled, this.windowMs(limits.heartbeatIntervalSeconds))
  }

  deadline(report: Report): Date {
    if (report.nextReportAt !== null) {
      return new Date(Date.parse(report.nextReportAt) + this.scheduledGraceMs)
    }

    if (!("lastHeartbeatAt" in report)) {
      throw new RangeError("missing_heartbeat")
    }

    return new Date(
      Date.parse(report.lastHeartbeatAt) + this.windowMs(report.heartbeatIntervalSeconds),
    )
  }

  evaluate(report: Report, now: Date): Readonly<{ aliveUntil: Date; isAlive: boolean }> {
    const aliveUntil = this.deadline(report)
    const stopped = report.stoppedAt !== undefined && report.stoppedAt !== null

    return { aliveUntil, isAlive: !stopped && now.getTime() < aliveUntil.getTime() }
  }

  private windowMs(seconds: number | null): number {
    if (seconds === null) {
      return this.minimumWindowMs
    }

    const window = seconds * this.intervals * 1000 + this.heartbeatGraceMs

    if (!Number.isSafeInteger(seconds) || seconds < 0 || !Number.isSafeInteger(window)) {
      throw new RangeError("invalid_heartbeat_interval")
    }

    return Math.max(this.minimumWindowMs, window)
  }
}
