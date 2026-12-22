import { z } from "zod"
import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"

export type InquiryErasureChange = Props

type Props = Readonly<{ inquiry_id: string; basis: "retention_expired" | "individual_number" }>

export class InquiryErasureValue {
  readonly inquiry_id
  readonly basis

  constructor(props: Props) {
    const value = InquiryErasureValue.schema.parse(props)

    this.inquiry_id = value.inquiry_id
    this.basis = value.basis
    Object.freeze(this)
  }

  /**
   * 問い合わせの内容の消去。`retention_expired` は保存期間を過ぎた終了した問い合わせ、`individual_number` は個人番号が
   * 紛れ込んだ問い合わせで、期間を待たずに消す。理由は自由記述にせず、この区分で残す。
   */
  static readonly schema = z.strictObject({
    inquiry_id: inquiryFieldsRules.id,
    basis: z.enum(["retention_expired", "individual_number"]),
  })
}
