import { ConflictError, NotFoundError, UnprocessableError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InquiryEntryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-entry.entity"
import {
  entryOf,
  individualNumber,
  nextId,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

const inquiryId = nextId()
const open = { status: "in_progress" as const, corrected: null, alreadyCorrected: false }

test("経過は終了していない問い合わせに足し、回答は経路を持ち、メモは持たない", () => {
  expect(InquiryEntryEntity.append(entryOf(inquiryId), open)).toBeInstanceOf(InquiryEntryEntity)
  const inquiryClosed = InquiryEntryEntity.append(entryOf(inquiryId), { ...open, status: "closed" })
  expect(inquiryClosed).toBeInstanceOf(ConflictError)
  expect(inquiryClosed).toMatchObject({ code: "inquiry_closed" })
  expect(() =>
    InquiryEntryEntity.append(entryOf(inquiryId, { kind: "response", channel: null }), open),
  ).toThrow()
  expect(() => InquiryEntryEntity.append(entryOf(inquiryId, { channel: "email" }), open)).toThrow()
  const inquiryIndividualNumberDetected = InquiryEntryEntity.append(
    entryOf(inquiryId, { body: individualNumber }),
    open,
  )
  expect(inquiryIndividualNumberDetected).toBeInstanceOf(UnprocessableError)
  expect(inquiryIndividualNumberDetected).toMatchObject({
    code: "inquiry_individual_number_detected",
  })
})

test("訂正は同じ問い合わせの同じ種類の記録を一度だけ指す", () => {
  const original = entryOf(inquiryId)
  const correction = entryOf(inquiryId, { corrects_id: original.id })
  expect(InquiryEntryEntity.append(correction, { ...open, corrected: original })).toBeInstanceOf(
    InquiryEntryEntity,
  )
  const inquiryEntryCorrectionNotFound = InquiryEntryEntity.append(correction, {
    ...open,
    corrected: undefined,
  })
  expect(inquiryEntryCorrectionNotFound).toBeInstanceOf(NotFoundError)
  expect(inquiryEntryCorrectionNotFound).toMatchObject({
    code: "inquiry_entry_correction_not_found",
  })
  const inquiryEntryCorrectionNotFound2 = InquiryEntryEntity.append(correction, {
    ...open,
    corrected: { ...original, inquiry_id: nextId() },
  })
  expect(inquiryEntryCorrectionNotFound2).toBeInstanceOf(NotFoundError)
  expect(inquiryEntryCorrectionNotFound2).toMatchObject({
    code: "inquiry_entry_correction_not_found",
  })
  const inquiryEntryCorrectionKindMismatch = InquiryEntryEntity.append(correction, {
    ...open,
    corrected: { ...original, kind: "response", channel: "email" },
  })
  expect(inquiryEntryCorrectionKindMismatch).toBeInstanceOf(ConflictError)
  expect(inquiryEntryCorrectionKindMismatch).toMatchObject({
    code: "inquiry_entry_correction_kind_mismatch",
  })
  const inquiryEntryAlreadyCorrected = InquiryEntryEntity.append(correction, {
    ...open,
    corrected: original,
    alreadyCorrected: true,
  })
  expect(inquiryEntryAlreadyCorrected).toBeInstanceOf(ConflictError)
  expect(inquiryEntryAlreadyCorrected).toMatchObject({ code: "inquiry_entry_already_corrected" })
})
