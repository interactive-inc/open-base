type Props = Readonly<{
  idempotencyKey: string
  digest: string
  reason: string
  operation: string
  detail: unknown
}>

/** 評価の変更一回分。再送を見分ける鍵と、履歴に残す理由と内容を持つ。 */
export class ReviewCommandValue {
  readonly idempotencyKey
  readonly digest
  readonly reason
  readonly operation
  readonly detail

  constructor(props: Props) {
    this.idempotencyKey = props.idempotencyKey
    this.digest = props.digest
    this.reason = props.reason
    this.operation = props.operation
    this.detail = props.detail
    Object.freeze(this)
  }

  /** 同じ冪等キーで保存した変更と、送られた内容が同じか。 */
  hasDigest(digest: string): boolean {
    return this.digest === digest
  }

  /** 判断の根拠など、受け付けた後に決まる内容を履歴に足す。鍵と照合値は変えない。 */
  withDetail(detail: unknown): ReviewCommandValue {
    return new ReviewCommandValue({
      idempotencyKey: this.idempotencyKey,
      digest: this.digest,
      reason: this.reason,
      operation: this.operation,
      detail,
    })
  }
}
