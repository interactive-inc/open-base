import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryErasureRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"
import { type StoredInquiry } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { expect, test } from "vitest"
import { EraseInquiry } from "@open-base/core/support/inquiry/application/erase-inquiry"
import { stateOf } from "@open-base/core/support/inquiry/test/application.test-support"
import type { InquiryErasureEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-erasure.entity"
import { inquiryOf } from "@open-base/core/support/inquiry/test/inquiry.test-support"

type InquiryErasureRecord = {
  inquiry_id: string
  basis: "retention_expired" | "individual_number"
  erased_at: string
  actor_account_id: string
  revision: number
}

type InquiryState = Readonly<{
  inquiry: StoredInquiry
  revision: number
  recordedAt: string
  escalated: boolean
  erased: boolean
}>

const inquiry = inquiryOf({ expected_revision: 3, status: "closed" })
const record: InquiryErasureRecord = {
  inquiry_id: inquiry.id,
  basis: "retention_expired",
  erased_at: "2027-03-01T00:00:00.000Z",
  actor_account_id: "account",
  revision: 4,
}

function fake(
  state: {
    replay?: InquiryErasureRecord
    erased?: InquiryErasureRecord
    current?: Partial<Omit<InquiryState, "inquiry">>
  } = {},
) {
  const saved: InquiryErasureEntity[] = []
  const context = {
    inquiriesRepository: repositoryFake(InquiryRepository, {
      readState: async () => stateOf(inquiry, state.current),
    }),
    erasuresRepository: repositoryFake(InquiryErasureRepository, {
      load: async () => ({ replay: state.replay ?? null, erased: state.erased ?? null }),
      save: async (erasure: InquiryErasureEntity) => {
        saved.push(erasure)
        return record
      },
    }),
  }
  const values = {
    canReadEscalated: false,
    today: "2027-03-01",
    retentionDays: 30,
    timeZone: "Asia/Tokyo",
  }
  return { context, values, saved }
}

const command = { inquiry_id: inquiry.id, basis: "retention_expired" as const }

test("保存期間を過ぎた終了した問い合わせを消し、記録した時刻を会社の日付にして数える", async () => {
  const { context, values, saved } = fake()
  expect(
    await new EraseInquiry(unitContext, context).execute({ ...values, ...command, key: "key" }),
  ).toEqual(record)
  expect(saved).toHaveLength(1)
  const early = fake({ current: { recordedAt: "2027-02-15T00:00:00.000Z" } })
  const inquiryRetentionNotElapsed = await new EraseInquiry(unitContext, early.context).execute({
    ...early.values,
    ...command,
    key: "key",
  })
  expect(inquiryRetentionNotElapsed).toBeInstanceOf(ConflictError)
  expect(inquiryRetentionNotElapsed).toMatchObject({ code: "inquiry_retention_not_elapsed" })
  // UTCでは1月29日でも、会社の時間帯では1月30日なので、30日後の3月1日に消せる。
  const boundary = { recordedAt: "2027-01-29T15:00:00.000Z" }
  const onTime = fake({ current: boundary })
  expect(
    await new EraseInquiry(unitContext, onTime.context).execute({
      ...onTime.values,
      ...command,
      key: "key",
    }),
  ).toEqual(record)
  const dayBefore = fake({ current: boundary })
  expect(
    await new EraseInquiry(unitContext, dayBefore.context).execute({
      ...dayBefore.values,
      ...command,
      today: "2027-02-28",
      key: "key",
    }),
  ).toMatchObject({ code: "inquiry_retention_not_elapsed" })
})

test("同じ冪等キーの再送は記録済みの消去を返し、違う依頼は拒否し、消去済みは消去済みとして返す", async () => {
  const replayed = fake({ replay: record })
  expect(
    await new EraseInquiry(unitContext, replayed.context).execute({
      ...replayed.values,
      ...command,
      key: "key",
    }),
  ).toEqual(record)
  const idempotencyKeyReused = await new EraseInquiry(unitContext, replayed.context).execute({
    ...replayed.values,
    ...command,
    basis: "individual_number",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  const erased = fake({ erased: record })
  const inquiryErased = await new EraseInquiry(unitContext, erased.context).execute({
    ...erased.values,
    ...command,
    key: "other",
  })
  expect(inquiryErased).toBeInstanceOf(ConflictError)
  expect(inquiryErased).toMatchObject({ code: "inquiry_erased" })
  const hidden = fake({ current: { escalated: true } })
  const inquiryNotFound = await new EraseInquiry(unitContext, hidden.context).execute({
    ...hidden.values,
    ...command,
    key: "key",
  })
  expect(inquiryNotFound).toBeInstanceOf(NotFoundError)
  expect(inquiryNotFound).toMatchObject({ code: "inquiry_not_found" })
  expect([...replayed.saved, ...erased.saved, ...hidden.saved]).toEqual([])
})

test("再送と消去済みの答えも、現在の閲覧権限で判定する", async () => {
  for (const replay of [true, false]) {
    const state = fake({
      ...(replay ? { replay: record } : { erased: record }),
      current: { escalated: true },
    })
    const props = { ...command, key: replay ? "key" : "other" }
    const eraseInquiry = new EraseInquiry(unitContext, state.context)
    const inquiryNotFound = await eraseInquiry.execute({ ...props, ...state.values })
    expect(inquiryNotFound).toBeInstanceOf(NotFoundError)
    expect(inquiryNotFound).toMatchObject({ code: "inquiry_not_found" })
    const answered = await eraseInquiry.execute({
      ...props,
      ...state.values,
      canReadEscalated: true,
    })
    if (replay) {
      expect(answered).toEqual(record)
    } else {
      expect(answered).toBeInstanceOf(ConflictError)
      expect(answered).toMatchObject({ code: "inquiry_erased" })
    }
    expect(state.saved).toEqual([])
  }
})
