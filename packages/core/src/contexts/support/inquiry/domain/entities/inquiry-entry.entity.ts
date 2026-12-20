import {
  inquiryEntryCommandSchema,
  type InquiryEntryCommand,
  type InquiryStatus,
  type StoredInquiryEntry,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import { containsIndividualNumber } from "@open-base/core/support/inquiry/domain/values/individual-number.value"

export type InquiryEntryFailure =
  | "inquiry_closed"
  | "inquiry_entry_correction_not_found"
  | "inquiry_entry_correction_kind_mismatch"
  | "inquiry_entry_already_corrected"
  | "inquiry_individual_number_detected"

/** 追記するときに読む、問い合わせと訂正する記録の状態。 */
export type InquiryEntryContext = Readonly<{
  status: InquiryStatus
  /** 訂正する記録。訂正でなければ null、同じ問い合わせに無ければ undefined。 */
  corrected: StoredInquiryEntry | null | undefined
  /** 訂正する記録を、すでに別の記録が訂正しているか。 */
  alreadyCorrected: boolean
}>

/**
 * 対応の経過の一件。追記だけで版を足さない。終了した問い合わせには追記せず、再開してから続ける。訂正は同じ問い合わせ
 * の同じ種類の記録を一度だけ指し、元の記録は残す。本文に個人番号に見える並びがあれば受け付けない。
 */
export class InquiryEntryEntity {
  private constructor(readonly snapshot: Readonly<InquiryEntryCommand>) {
    Object.freeze(this)
  }

  static append(
    input: InquiryEntryCommand,
    context: InquiryEntryContext,
  ): InquiryEntryEntity | InquiryEntryFailure {
    const next = Object.freeze(inquiryEntryCommandSchema.parse(input))
    if (containsIndividualNumber(next.body)) return "inquiry_individual_number_detected"
    if (context.status === "closed") return "inquiry_closed"
    if (next.corrects_id !== null) {
      const corrected = context.corrected
      if (!corrected || corrected.inquiry_id !== next.inquiry_id)
        return "inquiry_entry_correction_not_found"
      if (corrected.kind !== next.kind) return "inquiry_entry_correction_kind_mismatch"
      if (context.alreadyCorrected) return "inquiry_entry_already_corrected"
    }
    return new InquiryEntryEntity(next)
  }
}
