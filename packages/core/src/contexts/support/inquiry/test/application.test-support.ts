import type { InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { savedInquiryOf } from "@open-base/core/support/inquiry/test/inquiry.test-support"

type InquiryFlags = Readonly<{ recordedAt: string; escalated: boolean; erased: boolean }>

/** 問い合わせの最新の状態。 */
export function stateOf(inquiry: Readonly<InquiryChangeValue>, extra: Partial<InquiryFlags> = {}) {
  return {
    inquiry: savedInquiryOf(inquiry),
    revision: inquiry.expected_revision + 1,
    recordedAt: "2027-01-01T00:00:00.000Z",
    escalated: false,
    erased: false,
    ...extra,
  }
}
