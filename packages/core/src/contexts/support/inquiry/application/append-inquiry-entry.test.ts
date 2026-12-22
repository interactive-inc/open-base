import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryEntryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-entry.repository"
import { type InquiryEntryChange } from "@open-base/core/support/inquiry/domain/values/inquiry-entry.value"
import {
  type StoredInquiry,
  type InquiryChangeValue,
} from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { expect, test } from "vitest"
import { AppendInquiryEntry } from "@open-base/core/support/inquiry/application/append-inquiry-entry"
import { guardOf, stateOf } from "@open-base/core/support/inquiry/test/application.test-support"
import type { InquiryEntryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-entry.entity"
import { entryOf, inquiryOf } from "@open-base/core/support/inquiry/test/inquiry.test-support"

type InquiryState = Readonly<{
  inquiry: StoredInquiry
  revision: number
  recordedAt: string
  escalated: boolean
  erased: boolean
}>

const inquiry = inquiryOf({ expected_revision: 2, status: "in_progress" })

function fake(
  state: {
    inquiry?: Readonly<InquiryChangeValue> | null
    current?: Partial<Omit<InquiryState, "inquiry">>
    replay?: { snapshot: InquiryEntryChange; revision: number }
    existing?: InquiryEntryChange
    corrected?: InquiryEntryChange
    alreadyCorrected?: boolean
  } = {},
) {
  const saved: Array<{ entry: InquiryEntryEntity; references: readonly object[] }> = []
  const target = state.inquiry === undefined ? inquiry : state.inquiry
  const context = {
    inquiriesRepository: repositoryFake(InquiryRepository, {
      readState: async () => (target ? stateOf(target, state.current) : null),
      requireRevision: (id: string, revision: number) => guardOf(`${id}:${revision}`),
    }),
    entriesRepository: repositoryFake(InquiryEntryRepository, {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      readCorrected: async () => ({
        corrected: state.corrected,
        alreadyCorrected: state.alreadyCorrected ?? false,
      }),
      save: async (entry: InquiryEntryEntity, _key: string, references: readonly object[]) => {
        saved.push({ entry, references })
        return { id: entry.id, revision: 1 }
      },
    }),
  }
  return { context, saved }
}

test("経過は読んだ問い合わせの版が最新のままであることを同じバッチで確かめて足す", async () => {
  const entry = entryOf(inquiry.id)
  const { context, saved } = fake()
  expect(
    await new AppendInquiryEntry(unitContext, context).execute({
      ...entry,
      key: "key",
      canReadEscalated: false,
    }),
  ).toEqual({
    id: entry.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf(`${inquiry.id}:3`)])
})

test("記録済みの識別子、見えない問い合わせ、消去した問い合わせには足さない", async () => {
  const entry = entryOf(inquiry.id)
  const inquiryEntryExists = await new AppendInquiryEntry(
    unitContext,
    fake({ existing: entry }).context,
  ).execute({
    ...entry,
    key: "key",
    canReadEscalated: false,
  })
  expect(inquiryEntryExists).toBeInstanceOf(ConflictError)
  expect(inquiryEntryExists).toMatchObject({ code: "inquiry_entry_exists" })
  const inquiryNotFound = await new AppendInquiryEntry(
    unitContext,
    fake({ inquiry: null }).context,
  ).execute({
    ...entry,
    key: "key",
    canReadEscalated: false,
  })
  expect(inquiryNotFound).toBeInstanceOf(NotFoundError)
  expect(inquiryNotFound).toMatchObject({ code: "inquiry_not_found" })
  const inquiryNotFound2 = await new AppendInquiryEntry(
    unitContext,
    fake({ current: { escalated: true } }).context,
  ).execute({
    ...entry,
    key: "key",
    canReadEscalated: false,
  })
  expect(inquiryNotFound2).toBeInstanceOf(NotFoundError)
  expect(inquiryNotFound2).toMatchObject({ code: "inquiry_not_found" })
  const inquiryErased = await new AppendInquiryEntry(
    unitContext,
    fake({ current: { erased: true } }).context,
  ).execute({
    ...entry,
    key: "key",
    canReadEscalated: true,
  })
  expect(inquiryErased).toBeInstanceOf(ConflictError)
  expect(inquiryErased).toMatchObject({ code: "inquiry_erased" })
})

test("訂正は元の記録を読んで確かめ、同じ冪等キーで違う内容は拒否する", async () => {
  const original = entryOf(inquiry.id)
  const correction = entryOf(inquiry.id, { corrects_id: original.id })
  const inquiryEntryAlreadyCorrected = await new AppendInquiryEntry(
    unitContext,
    fake({ corrected: original, alreadyCorrected: true }).context,
  ).execute({ ...correction, key: "key", canReadEscalated: false })
  expect(inquiryEntryAlreadyCorrected).toBeInstanceOf(ConflictError)
  expect(inquiryEntryAlreadyCorrected).toMatchObject({ code: "inquiry_entry_already_corrected" })
  const replayed = fake({ replay: { snapshot: original, revision: 1 } })
  expect(
    await new AppendInquiryEntry(unitContext, replayed.context).execute({
      ...original,
      key: "key",
      canReadEscalated: false,
    }),
  ).toEqual({
    id: original.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new AppendInquiryEntry(unitContext, replayed.context).execute({
    ...correction,
    key: "key",
    canReadEscalated: false,
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(replayed.saved).toEqual([])
})
