import { expect, test } from "vitest"
import { appendInquiryEntry } from "@open-base/core/support/inquiry/application/append-inquiry-entry"
import {
  guardOf,
  stateOf,
} from "@open-base/core/support/inquiry/application/application.test-support"
import type { InquiryEntryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-entry.entity"
import type {
  InquiryCommand,
  InquiryEntryCommand,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import { entryOf, inquiryOf } from "@open-base/core/support/inquiry/domain/inquiry.test-support"
import type { InquiryState } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"

const inquiry = inquiryOf({ expected_revision: 2, status: "in_progress" })

function fake(
  state: {
    inquiry?: InquiryCommand | null
    current?: Partial<Omit<InquiryState, "inquiry">>
    replay?: { snapshot: InquiryEntryCommand; revision: number }
    existing?: InquiryEntryCommand
    corrected?: InquiryEntryCommand
    alreadyCorrected?: boolean
  } = {},
) {
  const saved: Array<{ entry: InquiryEntryEntity; references: readonly D1PreparedStatement[] }> = []
  const target = state.inquiry === undefined ? inquiry : state.inquiry
  const context = {
    inquiries: {
      readState: async () => (target ? stateOf(target, state.current) : null),
      requireRevision: (id: string, revision: number) => guardOf(`${id}:${revision}`),
    },
    entries: {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      readCorrected: async () => ({
        corrected: state.corrected,
        alreadyCorrected: state.alreadyCorrected ?? false,
      }),
      save: async (
        entry: InquiryEntryEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ entry, references })
        return { id: entry.snapshot.id, revision: 1 }
      },
    },
  }
  return { context, saved }
}

test("経過は読んだ問い合わせの版が最新のままであることを同じバッチで確かめて足す", async () => {
  const entry = entryOf(inquiry.id)
  const { context, saved } = fake()
  expect(await appendInquiryEntry(context, entry, "key", false)).toEqual({
    id: entry.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf(`${inquiry.id}:3`)])
})

test("記録済みの識別子、見えない問い合わせ、消去した問い合わせには足さない", async () => {
  const entry = entryOf(inquiry.id)
  expect(await appendInquiryEntry(fake({ existing: entry }).context, entry, "key", false)).toBe(
    "inquiry_entry_exists",
  )
  expect(await appendInquiryEntry(fake({ inquiry: null }).context, entry, "key", false)).toBe(
    "inquiry_not_found",
  )
  expect(
    await appendInquiryEntry(fake({ current: { escalated: true } }).context, entry, "key", false),
  ).toBe("inquiry_not_found")
  expect(
    await appendInquiryEntry(fake({ current: { erased: true } }).context, entry, "key", true),
  ).toBe("inquiry_erased")
})

test("訂正は元の記録を読んで確かめ、同じ冪等キーで違う内容は拒否する", async () => {
  const original = entryOf(inquiry.id)
  const correction = entryOf(inquiry.id, { corrects_id: original.id })
  expect(
    await appendInquiryEntry(
      fake({ corrected: original, alreadyCorrected: true }).context,
      correction,
      "key",
      false,
    ),
  ).toBe("inquiry_entry_already_corrected")
  const replayed = fake({ replay: { snapshot: original, revision: 1 } })
  expect(await appendInquiryEntry(replayed.context, original, "key", false)).toEqual({
    id: original.id,
    revision: 1,
  })
  expect(await appendInquiryEntry(replayed.context, correction, "key", false)).toBe(
    "idempotency_key_reused",
  )
  expect(replayed.saved).toEqual([])
})
