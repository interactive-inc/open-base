import { ConflictError, NotFoundError, UnprocessableError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { InquiryEntryValue } from "@open-base/core/support/inquiry/domain/values/inquiry-entry.value"
import type { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import { IndividualNumberValue } from "@open-base/core/support/inquiry/domain/values/individual-number.value"

/** 追記するときに読む、問い合わせと訂正する記録の状態。 */
type InquiryEntryContext = Readonly<{
  status: InquiryEntity["status"]
  /** 訂正する記録。訂正でなければ null、同じ問い合わせに無ければ undefined。 */
  corrected: InquiryEntryEntity | null | undefined
  /** 訂正する記録を、すでに別の記録が訂正しているか。 */
  alreadyCorrected: boolean
}>

type Props = Readonly<{
  id: string
  inquiryId: string
  kind: "response" | "note"
  channel: "other" | "email" | "in_person" | "phone" | "form" | "chat" | null
  correctsId: string | null
  /** 消去した問い合わせでは null。 */
  body: string | null
}>

/**
 * 対応の経過の一件。追記だけで版を足さない。終了した問い合わせには追記せず、再開してから続ける。訂正は同じ問い合わせ
 * の同じ種類の記録を一度だけ指し、元の記録は残す。本文に個人番号に見える並びがあれば受け付けない。
 */
export class InquiryEntryEntity {
  readonly id
  readonly inquiryId
  readonly kind
  readonly channel
  readonly correctsId
  readonly body

  constructor(props: Props) {
    this.id = props.id
    this.inquiryId = props.inquiryId
    this.kind = props.kind
    this.channel = props.channel
    this.correctsId = props.correctsId
    this.body = props.body
    Object.freeze(this)
  }

  static append(
    next: InquiryEntryValue,
    context: InquiryEntryContext,
  ): InquiryEntryEntity | ConflictError | NotFoundError | UnprocessableError {
    if (IndividualNumberValue.findIn(next.body)) {
      return new UnprocessableError("inquiry_individual_number_detected")
    }

    if (context.status === "closed") {
      return new ConflictError("inquiry_closed")
    }

    if (next.corrects_id !== null) {
      if (!context.corrected || context.corrected.inquiryId !== next.inquiry_id) {
        return new NotFoundError("inquiry_entry_correction_not_found")
      }

      if (context.corrected.kind !== next.kind) {
        return new ConflictError("inquiry_entry_correction_kind_mismatch")
      }

      if (context.alreadyCorrected) {
        return new ConflictError("inquiry_entry_already_corrected")
      }
    }

    return InquiryEntryEntity.from(next)
  }

  /** 同じ冪等キーで送られた内容が、この経過と同じか。 */
  isSameAs(command: InquiryEntryValue) {
    return sameJson(this, InquiryEntryEntity.from(command))
  }

  private static from(next: InquiryEntryValue) {
    return new InquiryEntryEntity({
      id: next.id,
      inquiryId: next.inquiry_id,
      kind: next.kind,
      channel: next.channel,
      correctsId: next.corrects_id,
      body: next.body,
    })
  }
}
