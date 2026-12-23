import { SealedEnvelope } from "@open-base/core/lib/crypto/sealed-envelope"

type Props = Readonly<{ fromKeyId: number; limit: number }>

/** 暗号化し直す依頼。元の鍵の識別子と、一度に進める行の数を持つ。 */
export class ResealRequest {
  /** 一度に暗号化し直す行の上限。一行につき確かめる文と更新する文の二つをバッチに並べる。 */
  private static readonly MAX_ROWS = 50

  readonly fromKeyId: number
  readonly limit: number

  constructor(props: Props) {
    this.fromKeyId = props.fromKeyId
    this.limit = props.limit

    Object.freeze(this)
  }

  /** 鍵の識別子が封筒に入る範囲の整数で、行の数が1から上限までか。 */
  get isValid() {
    return (
      Number.isSafeInteger(this.fromKeyId) &&
      this.fromKeyId >= 1 &&
      this.fromKeyId <= SealedEnvelope.MAX_KEY_ID &&
      Number.isSafeInteger(this.limit) &&
      this.limit >= 1 &&
      this.limit <= ResealRequest.MAX_ROWS
    )
  }
}
