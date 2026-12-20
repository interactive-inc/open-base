import { expect, test } from "vitest"
import { InquiryEntryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-entry.entity"
import {
  entryOf,
  individualNumber,
  nextId,
} from "@open-base/core/support/inquiry/domain/inquiry.test-support"

const inquiryId = nextId()
const open = { status: "in_progress" as const, corrected: null, alreadyCorrected: false }

test("経過は終了していない問い合わせに足し、回答は経路を持ち、メモは持たない", () => {
  expect(InquiryEntryEntity.append(entryOf(inquiryId), open)).toBeInstanceOf(InquiryEntryEntity)
  expect(InquiryEntryEntity.append(entryOf(inquiryId), { ...open, status: "closed" })).toBe(
    "inquiry_closed",
  )
  expect(() =>
    InquiryEntryEntity.append(entryOf(inquiryId, { kind: "response", channel: null }), open),
  ).toThrow()
  expect(() => InquiryEntryEntity.append(entryOf(inquiryId, { channel: "email" }), open)).toThrow()
  expect(InquiryEntryEntity.append(entryOf(inquiryId, { body: individualNumber }), open)).toBe(
    "inquiry_individual_number_detected",
  )
})

test("訂正は同じ問い合わせの同じ種類の記録を一度だけ指す", () => {
  const original = entryOf(inquiryId)
  const correction = entryOf(inquiryId, { corrects_id: original.id })
  expect(InquiryEntryEntity.append(correction, { ...open, corrected: original })).toBeInstanceOf(
    InquiryEntryEntity,
  )
  expect(InquiryEntryEntity.append(correction, { ...open, corrected: undefined })).toBe(
    "inquiry_entry_correction_not_found",
  )
  expect(
    InquiryEntryEntity.append(correction, {
      ...open,
      corrected: { ...original, inquiry_id: nextId() },
    }),
  ).toBe("inquiry_entry_correction_not_found")
  expect(
    InquiryEntryEntity.append(correction, {
      ...open,
      corrected: { ...original, kind: "response", channel: "email" },
    }),
  ).toBe("inquiry_entry_correction_kind_mismatch")
  expect(
    InquiryEntryEntity.append(correction, { ...open, corrected: original, alreadyCorrected: true }),
  ).toBe("inquiry_entry_already_corrected")
})
