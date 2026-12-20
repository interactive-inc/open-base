import { expect, test } from "vitest"
import {
  saveInquiryLink,
  type InquiryLinkPreparation,
} from "@open-base/core/support/inquiry/application/save-inquiry-link"
import {
  guardOf,
  stateOf,
} from "@open-base/core/support/inquiry/application/application.test-support"
import type { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import { inquiryOf, linkOf } from "@open-base/core/support/inquiry/domain/inquiry.test-support"

const inquiry = inquiryOf()

function fake(state: { otherConfirmed?: boolean; human?: boolean; missing?: boolean } = {}) {
  const saved: Array<{ link: InquiryLinkEntity; references: readonly D1PreparedStatement[] }> = []
  const context = {
    inquiries: { readState: async () => stateOf(inquiry) },
    links: {
      load: async () => ({ replay: null, latest: null }),
      hasOtherConfirmed: async () => state.otherConfirmed ?? false,
      save: async (
        link: InquiryLinkEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ link, references })
        return { id: link.snapshot.id, revision: 1 }
      },
    },
  }
  const preparation: InquiryLinkPreparation = {
    canReadEscalated: false,
    confirmedByHuman: state.human ?? true,
    checkTarget: async () =>
      state.missing
        ? "person_not_found"
        : { statements: [guardOf("person")], corporateNumber: null },
  }
  return { context, preparation, saved }
}

test("人の本人の確認で確定し、結び付け先を確かめた条件を保存と同じバッチに並べる", async () => {
  const link = linkOf(inquiry.id)
  const { context, preparation, saved } = fake()
  expect(await saveInquiryLink(context, link, "key", preparation)).toEqual({
    id: link.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf("person")])
})

test("確定済みの結び付けがある、結び付け先が無い、人の確認が無いときは確定しない", async () => {
  const link = linkOf(inquiry.id)
  for (const [state, failure] of [
    [{ otherConfirmed: true }, "inquiry_link_already_confirmed"],
    [{ missing: true }, "person_not_found"],
    [{ human: false }, "inquiry_link_human_confirmation_required"],
  ] as const) {
    const { context, preparation, saved } = fake(state)
    expect(await saveInquiryLink(context, link, "key", preparation)).toBe(failure)
    expect(saved).toEqual([])
  }
})
