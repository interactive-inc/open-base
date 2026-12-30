type Props = Readonly<{
  createdAt: Date
  activatedAt: Date | null
  revokedAt: Date | null
}>

/** 外部の主体とアカウントの紐付け。開始時刻を含み失効時刻を含まない。未有効のまま取り消す場合もある。 */
export class IdentityBindingPeriodValue {
  readonly createdAtMs: number
  readonly activatedAtMs: number | null
  readonly revokedAtMs: number | null

  constructor(props: Props) {
    this.createdAtMs = props.createdAt.getTime()
    this.activatedAtMs = props.activatedAt?.getTime() ?? null
    this.revokedAtMs = props.revokedAt?.getTime() ?? null
    Object.freeze(this)
  }

  chronologyIssue():
    | "invalid_shape"
    | "activation_before_creation"
    | "revocation_before_creation"
    | "revocation_before_activation"
    | null {
    if (
      !Number.isFinite(this.createdAtMs) ||
      (this.activatedAtMs !== null && !Number.isFinite(this.activatedAtMs)) ||
      (this.revokedAtMs !== null && !Number.isFinite(this.revokedAtMs))
    ) {
      return "invalid_shape"
    }

    if (this.activatedAtMs !== null && this.activatedAtMs < this.createdAtMs) {
      return "activation_before_creation"
    }

    if (this.revokedAtMs !== null && this.revokedAtMs < this.createdAtMs) {
      return "revocation_before_creation"
    }

    if (
      this.activatedAtMs !== null &&
      this.revokedAtMs !== null &&
      this.revokedAtMs < this.activatedAtMs
    ) {
      return "revocation_before_activation"
    }

    return null
  }

  get state(): "active" | "pending" | "revoked" {
    if (this.revokedAtMs !== null) {
      return "revoked"
    }

    return this.activatedAtMs === null ? "pending" : "active"
  }

  contains(at: Date): boolean {
    const time = at.getTime()

    return (
      Number.isFinite(time) &&
      this.activatedAtMs !== null &&
      time >= this.activatedAtMs &&
      (this.revokedAtMs === null || time < this.revokedAtMs)
    )
  }
}
