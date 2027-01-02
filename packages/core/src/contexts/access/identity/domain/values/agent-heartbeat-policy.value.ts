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

  /** 送信元の時計のずれを引き継がず、受信側の時計に次回予定を移す。 */
  scheduledAt(
    props: Readonly<{ sentAt: Date; receivedAt: Date; nextReportAt: Date; maximumDelayMs: number }>,
  ): Date {
    if (
      !Number.isSafeInteger(props.maximumDelayMs) ||
      props.maximumDelayMs < 0 ||
      !Number.isFinite(props.receivedAt.getTime())
    ) {
      throw new RangeError("invalid_scheduled_delay")
    }

    const declared = props.nextReportAt.getTime() - props.sentAt.getTime()

    const delay = Number.isFinite(declared)
      ? Math.min(Math.max(declared, 0), props.maximumDelayMs)
      : 0

    return new Date(props.receivedAt.getTime() + delay)
  }

  /** 端末を交換したとき、前の割当先での設定反映を引き継がない。 */
  static isApplied(
    props: Readonly<{
      hostId: string | null
      expectedRevision: string
      latest: Readonly<{ hostId: string; succeeded: boolean; revision: string | null }> | null
    }>,
  ): boolean {
    return (
      props.hostId !== null &&
      props.latest?.succeeded === true &&
      props.latest.hostId === props.hostId &&
      props.latest.revision === props.expectedRevision
    )
  }

  static rejection(
    props: Readonly<{
      ownerAccountId: string
      reporterAccountId: string
      running: boolean
      assignedHostId: string | null
      hostId: string
    }>,
  ) {
    if (props.ownerAccountId !== props.reporterAccountId) {
      return "forbidden"
    }

    if (!props.running) {
      return "not_running"
    }

    return props.assignedHostId === props.hostId ? null : "host_mismatch"
  }

  /** 停止中の割当と別の端末を除き、応答のある最新の実行を選ぶ。 */
  static active<T extends Readonly<{ hostId: string; isAlive: boolean; lastHeartbeatAt: string }>>(
    props: Readonly<{ running: boolean; hostId: string | null; instances: readonly T[] }>,
  ): T | null {
    if (!props.running || props.hostId === null) {
      return null
    }

    let latest: T | null = null

    for (const instance of props.instances) {
      if (
        instance.hostId === props.hostId &&
        instance.isAlive &&
        (latest === null || instance.lastHeartbeatAt > latest.lastHeartbeatAt)
      ) {
        latest = instance
      }
    }

    return latest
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
