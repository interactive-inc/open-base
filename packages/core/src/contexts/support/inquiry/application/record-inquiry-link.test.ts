import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ReadOrganizationCorporateNumber } from "@open-base/core/external/organization/interface/queries/read-organization-corporate-number"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryLinkRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-link.repository"
import { expect, test } from "vitest"
import { RecordInquiryLink } from "@open-base/core/support/inquiry/application/record-inquiry-link"
import { stateOf } from "@open-base/core/support/inquiry/test/application.test-support"
import type { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import { inquiryOf, linkOf } from "@open-base/core/support/inquiry/test/inquiry.test-support"

const inquiry = inquiryOf()

function fake(
  state: {
    replay?: { snapshot: ReturnType<typeof linkOf>; revision: number }
    otherConfirmed?: boolean
    human?: boolean
    missing?: boolean
    corporateNumber?: string
  } = {},
) {
  const saved: InquiryLinkEntity[] = []
  const context = {
    inquiriesRepository: repositoryFake(InquiryRepository, {
      readState: async () => stateOf(inquiry),
    }),
    linksRepository: repositoryFake(InquiryLinkRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: null }),
      hasOtherConfirmed: async () => state.otherConfirmed ?? false,
      save: async (link: InquiryLinkEntity) => {
        saved.push(link)
        return { id: link.id, revision: 1 }
      },
    }),
    isKnownPerson: repositoryFake(IsKnownPerson, { execute: async () => !state.missing }),
    readOrganizationCorporateNumber: repositoryFake(ReadOrganizationCorporateNumber, {
      execute: async () =>
        state.missing ? null : { corporate_number: state.corporateNumber ?? null },
    }),
  }
  const values = {
    canReadEscalated: false,
    confirmedByHuman: state.human ?? true,
  }
  return { context, values, saved }
}

test("人の本人の確認で、記録された結び付け先に確定する", async () => {
  const link = linkOf(inquiry.id)
  const { context, values, saved } = fake()
  expect(
    await new RecordInquiryLink(unitContext, context).execute({ ...values, ...link, key: "key" }),
  ).toEqual({
    id: link.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
})

test("確定済みの結び付けがある、結び付け先が無い、人の確認が無いときは確定しない", async () => {
  const link = linkOf(inquiry.id)
  for (const [state, kind, failure] of [
    [{ otherConfirmed: true }, ConflictError, "inquiry_link_already_confirmed"],
    [{ missing: true }, NotFoundError, "person_not_found"],
    [{ human: false }, ConflictError, "inquiry_link_human_confirmation_required"],
  ] as const) {
    const { context, values, saved } = fake(state)
    const result = await new RecordInquiryLink(unitContext, context).execute({
      ...values,
      ...link,
      key: "key",
    })
    expect(result).toBeInstanceOf(kind)
    expect(result).toMatchObject({ code: failure })
    expect(saved).toEqual([])
  }
})

test("組織への結び付けは、組織が無ければ断り、名乗った法人番号との一致で確定できる", async () => {
  const link = linkOf(inquiry.id, {
    target: { type: "organization", organization_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
  })
  const missing = fake({ missing: true })
  expect(
    await new RecordInquiryLink(unitContext, missing.context).execute({
      ...missing.values,
      ...link,
      key: "key",
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "organization_not_found" })
  const known = fake()
  expect(
    await new RecordInquiryLink(unitContext, known.context).execute({
      ...known.values,
      ...link,
      key: "key",
    }),
  ).toEqual({ id: link.id, revision: 1 })
})

test("同じ冪等キーの再送は、結び付け先の確認より先に保存済みの版を返し、内容が違えば拒否する", async () => {
  const link = linkOf(inquiry.id)
  const { context, values, saved } = fake({
    replay: { snapshot: link, revision: 1 },
    missing: true,
    otherConfirmed: true,
  })
  const recordInquiryLink = new RecordInquiryLink(unitContext, context)
  expect(await recordInquiryLink.execute({ ...values, ...link, key: "key" })).toEqual({
    id: link.id,
    revision: 1,
  })
  expect(
    await recordInquiryLink.execute({ ...values, ...link, reason: "Other", key: "key" }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})
