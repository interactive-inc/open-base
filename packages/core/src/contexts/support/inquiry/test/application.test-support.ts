import { fakeWriteEffect } from "@open-base/core/lib/database/context.test-support"
import {
  type StoredInquiry,
  type InquiryChangeValue,
} from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"

type InquiryState = Readonly<{
  inquiry: StoredInquiry
  revision: number
  recordedAt: string
  escalated: boolean
  erased: boolean
}>

/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
export const guardOf = (name: string) => fakeWriteEffect({ name })

/** 問い合わせの最新の状態。 */
export function stateOf(
  inquiry: Readonly<InquiryChangeValue>,
  extra: Partial<Omit<InquiryState, "inquiry">> = {},
): InquiryState {
  return {
    inquiry,
    revision: inquiry.expected_revision + 1,
    recordedAt: "2027-01-01T00:00:00.000Z",
    escalated: false,
    erased: false,
    ...extra,
  }
}
