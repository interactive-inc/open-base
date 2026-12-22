import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryLinkRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-link.repository"
import { expect, test } from "vitest"
import {
  RecordInquiryLink,
  type InquiryLinkReferences,
} from "@open-base/core/support/inquiry/application/record-inquiry-link"
import { guardOf, stateOf } from "@open-base/core/support/inquiry/test/application.test-support"
import type { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import { inquiryOf, linkOf } from "@open-base/core/support/inquiry/test/inquiry.test-support"

const inquiry = inquiryOf()

function fake(state: { otherConfirmed?: boolean; human?: boolean; missing?: boolean } = {}) {
  const saved: Array<{ link: InquiryLinkEntity; references: readonly object[] }> = []
  const context = {
    inquiriesRepository: repositoryFake(InquiryRepository, {
      readState: async () => stateOf(inquiry),
    }),
    linksRepository: repositoryFake(InquiryLinkRepository, {
      load: async () => ({ replay: null, latest: null }),
      hasOtherConfirmed: async () => state.otherConfirmed ?? false,
      save: async (link: InquiryLinkEntity, _key: string, references: readonly object[]) => {
        saved.push({ link, references })
        return { id: link.id, revision: 1 }
      },
    }),
  }
  const preparation: InquiryLinkReferences<WriteEffect> = {
    canReadEscalated: false,
    confirmedByHuman: state.human ?? true,
    checkTarget: async () =>
      state.missing
        ? new NotFoundError("person_not_found")
        : { statements: [guardOf("person")], corporateNumber: null },
  }
  return { context, preparation, saved }
}

test("人の本人の確認で確定し、結び付け先を確かめた条件を保存と同じバッチに並べる", async () => {
  const link = linkOf(inquiry.id)
  const { context, preparation, saved } = fake()
  expect(
    await new RecordInquiryLink(unitContext, { ...context, ...preparation }).execute({
      ...link,
      key: "key",
    }),
  ).toEqual({
    id: link.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf("person")])
})

test("確定済みの結び付けがある、結び付け先が無い、人の確認が無いときは確定しない", async () => {
  const link = linkOf(inquiry.id)
  for (const [state, kind, failure] of [
    [{ otherConfirmed: true }, ConflictError, "inquiry_link_already_confirmed"],
    [{ missing: true }, NotFoundError, "person_not_found"],
    [{ human: false }, ConflictError, "inquiry_link_human_confirmation_required"],
  ] as const) {
    const { context, preparation, saved } = fake(state)
    const result = await new RecordInquiryLink(unitContext, { ...context, ...preparation }).execute(
      {
        ...link,
        key: "key",
      },
    )
    expect(result).toBeInstanceOf(kind)
    expect(result).toMatchObject({ code: failure })
    expect(saved).toEqual([])
  }
})
