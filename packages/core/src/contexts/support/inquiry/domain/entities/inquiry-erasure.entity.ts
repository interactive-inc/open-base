import { ConflictError } from "@open-base/core/lib/errors"
import {
  InquiryErasureValue,
  type InquiryErasureChange,
} from "@open-base/core/support/inquiry/domain/values/inquiry-erasure.value"
import { type InquiryStatus } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"

/** 消去を判断するときに読む、問い合わせの最新の版。 */
type InquiryErasureTarget = Readonly<{
  revision: number
  status: InquiryStatus
  /** 最新の版を記録した会社の日付。終了した問い合わせでは、終了した日になる。 */
  recordedOn: string
}>

type Props = Readonly<{
  inquiryId: string
  basis: "retention_expired" | "individual_number"
  target: InquiryErasureTarget
}>

/**
 * 問い合わせの内容の消去。保存期間による消去は、終了した問い合わせで、終了した日から保存期間の日数を過ぎたものに
 * 限る。保存期間が設定されていなければ消さない。個人番号が紛れ込んだ問い合わせは、状態と期間によらず消せる。
 */
export class InquiryErasureEntity {
  readonly inquiryId
  readonly basis
  readonly target

  private constructor(props: Props) {
    this.inquiryId = props.inquiryId
    this.basis = props.basis
    this.target = props.target
    Object.freeze(this)
  }

  static plan(
    input: InquiryErasureChange,
    target: InquiryErasureTarget,
    today: string,
    retentionDays: number | null,
  ): InquiryErasureEntity | ConflictError {
    const command = new InquiryErasureValue(input)

    if (command.basis === "retention_expired") {
      if (retentionDays === null) {
        return new ConflictError("inquiry_retention_unset")
      }

      if (target.status !== "closed") {
        return new ConflictError("inquiry_not_closed")
      }

      if (InquiryErasureEntity.addDays(target.recordedOn, retentionDays) > today) {
        return new ConflictError("inquiry_retention_not_elapsed")
      }
    }

    return new InquiryErasureEntity({ inquiryId: command.inquiry_id, basis: command.basis, target })
  }

  /** 日付に日数を足す。 */
  static addDays(date: string, days: number) {
    const value = new Date(`${date}T00:00:00Z`)

    value.setUTCDate(value.getUTCDate() + days)

    return value.toISOString().slice(0, 10)
  }
}
