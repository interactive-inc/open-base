import { ConflictError, NotFoundError, UnprocessableError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InquiryEntryValue } from "@open-base/core/support/inquiry/domain/values/inquiry-entry.value"
import { InquiryEntryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-entry.entity"
import {
  entryOf,
  individualNumber,
  nextId,
  savedEntryOf,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

type AppendContext = Parameters<typeof InquiryEntryEntity.append>[1]

const append = (input: ReturnType<typeof entryOf>, context: AppendContext) =>
  InquiryEntryEntity.append(new InquiryEntryValue(input), context)

const inquiryId = nextId()
const open = { status: "in_progress" as const, corrected: null, alreadyCorrected: false }

test("経過は終了していない問い合わせに足し、回答は経路を持ち、メモは持たない", () => {
  expect(append(entryOf(inquiryId), open)).toBeInstanceOf(InquiryEntryEntity)
  const inquiryClosed = append(entryOf(inquiryId), { ...open, status: "closed" })
  expect(inquiryClosed).toBeInstanceOf(ConflictError)
  expect(inquiryClosed).toMatchObject({ code: "inquiry_closed" })
  expect(() => append(entryOf(inquiryId, { kind: "response", channel: null }), open)).toThrow()
  expect(() => append(entryOf(inquiryId, { channel: "email" }), open)).toThrow()
  const inquiryIndividualNumberDetected = append(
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
  expect(append(correction, { ...open, corrected: savedEntryOf(original) })).toBeInstanceOf(
    InquiryEntryEntity,
  )
  const inquiryEntryCorrectionNotFound = append(correction, {
    ...open,
    corrected: undefined,
  })
  expect(inquiryEntryCorrectionNotFound).toBeInstanceOf(NotFoundError)
  expect(inquiryEntryCorrectionNotFound).toMatchObject({
    code: "inquiry_entry_correction_not_found",
  })
  const inquiryEntryCorrectionNotFound2 = append(correction, {
    ...open,
    corrected: savedEntryOf({ ...original, inquiry_id: nextId() }),
  })
  expect(inquiryEntryCorrectionNotFound2).toBeInstanceOf(NotFoundError)
  expect(inquiryEntryCorrectionNotFound2).toMatchObject({
    code: "inquiry_entry_correction_not_found",
  })
  const inquiryEntryCorrectionKindMismatch = append(correction, {
    ...open,
    corrected: savedEntryOf({ ...original, kind: "response" }),
  })
  expect(inquiryEntryCorrectionKindMismatch).toBeInstanceOf(ConflictError)
  expect(inquiryEntryCorrectionKindMismatch).toMatchObject({
    code: "inquiry_entry_correction_kind_mismatch",
  })
  const inquiryEntryAlreadyCorrected = append(correction, {
    ...open,
    corrected: savedEntryOf(original),
    alreadyCorrected: true,
  })
  expect(inquiryEntryAlreadyCorrected).toBeInstanceOf(ConflictError)
  expect(inquiryEntryAlreadyCorrected).toMatchObject({ code: "inquiry_entry_already_corrected" })
})
