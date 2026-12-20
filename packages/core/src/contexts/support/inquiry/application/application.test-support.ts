import type { InquiryCommand } from "@open-base/core/support/inquiry/domain/inquiry-command"
import type { InquiryState } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"

/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
export const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

/** 問い合わせの最新の状態。 */
export function stateOf(
  inquiry: InquiryCommand,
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
