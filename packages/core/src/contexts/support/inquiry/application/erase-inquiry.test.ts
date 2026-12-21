import { expect, test } from "vitest"
import {
  eraseInquiry,
  type InquiryErasurePreparation,
} from "@open-base/core/support/inquiry/application/erase-inquiry"
import { stateOf } from "@open-base/core/support/inquiry/application/application.test-support"
import type { InquiryErasureEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-erasure.entity"
import { inquiryOf } from "@open-base/core/support/inquiry/domain/inquiry.test-support"
import type { InquiryState } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryErasureRecord } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"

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
    inquiries: { readState: async () => stateOf(inquiry, state.current) },
    erasures: {
      load: async () => ({ replay: state.replay ?? null, erased: state.erased ?? null }),
      save: async (erasure: InquiryErasureEntity) => {
        saved.push(erasure)
        return record
      },
    },
  }
  const preparation: InquiryErasurePreparation = {
    canReadEscalated: false,
    today: "2027-03-01",
    retentionDays: 30,
    businessDateOf: (recordedAt) => recordedAt.slice(0, 10),
  }
  return { context, preparation, saved }
}

const command = { inquiry_id: inquiry.id, basis: "retention_expired" as const }

test("保存期間を過ぎた終了した問い合わせを消し、記録した時刻を会社の日付にして数える", async () => {
  const { context, preparation, saved } = fake()
  expect(await eraseInquiry(context, command, "key", preparation)).toEqual(record)
  expect(saved).toHaveLength(1)
  const early = fake({ current: { recordedAt: "2027-02-15T00:00:00.000Z" } })
  expect(await eraseInquiry(early.context, command, "key", early.preparation)).toBe(
    "inquiry_retention_not_elapsed",
  )
})

test("同じ冪等キーの再送は記録済みの消去を返し、違う依頼は拒否し、消去済みは消去済みとして返す", async () => {
  const replayed = fake({ replay: record })
  expect(await eraseInquiry(replayed.context, command, "key", replayed.preparation)).toEqual(record)
  expect(
    await eraseInquiry(
      replayed.context,
      { ...command, basis: "individual_number" },
      "key",
      replayed.preparation,
    ),
  ).toBe("idempotency_key_reused")
  const erased = fake({ erased: record })
  expect(await eraseInquiry(erased.context, command, "other", erased.preparation)).toBe(
    "inquiry_erased",
  )
  const hidden = fake({ current: { escalated: true } })
  expect(await eraseInquiry(hidden.context, command, "key", hidden.preparation)).toBe(
    "inquiry_not_found",
  )
  expect([...replayed.saved, ...erased.saved, ...hidden.saved]).toEqual([])
})

test("再送と消去済みの答えも、今その問い合わせを見られる人にだけ返す", async () => {
  const replayed = fake({ replay: record, current: { escalated: true } })
  expect(await eraseInquiry(replayed.context, command, "key", replayed.preparation)).toBe(
    "inquiry_not_found",
  )
  expect(
    await eraseInquiry(replayed.context, command, "key", {
      ...replayed.preparation,
      canReadEscalated: true,
    }),
  ).toEqual(record)
  const erased = fake({ erased: record, current: { escalated: true } })
  expect(await eraseInquiry(erased.context, command, "other", erased.preparation)).toBe(
    "inquiry_not_found",
  )
  expect(
    await eraseInquiry(erased.context, command, "other", {
      ...erased.preparation,
      canReadEscalated: true,
    }),
  ).toBe("inquiry_erased")
})
