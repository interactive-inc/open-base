import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InquiryErasureEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-erasure.entity"
import { nextId } from "@open-base/core/support/inquiry/test/inquiry.test-support"

const inquiryId = nextId()
const closed = { revision: 3, status: "closed" as const, recordedOn: "2027-01-01" }

test("保存期間による消去は、終了した日から日数を過ぎた終了した問い合わせに限る", () => {
  const command = { inquiry_id: inquiryId, basis: "retention_expired" as const }
  expect(InquiryErasureEntity.plan(command, closed, "2027-01-31", 30)).toBeInstanceOf(
    InquiryErasureEntity,
  )
  const inquiryRetentionNotElapsed = InquiryErasureEntity.plan(command, closed, "2027-01-30", 30)
  expect(inquiryRetentionNotElapsed).toBeInstanceOf(ConflictError)
  expect(inquiryRetentionNotElapsed).toMatchObject({ code: "inquiry_retention_not_elapsed" })
  const inquiryRetentionUnset = InquiryErasureEntity.plan(command, closed, "2027-12-31", null)
  expect(inquiryRetentionUnset).toBeInstanceOf(ConflictError)
  expect(inquiryRetentionUnset).toMatchObject({ code: "inquiry_retention_unset" })
  const inquiryNotClosed = InquiryErasureEntity.plan(
    command,
    { ...closed, status: "resolved" },
    "2027-12-31",
    30,
  )
  expect(inquiryNotClosed).toBeInstanceOf(ConflictError)
  expect(inquiryNotClosed).toMatchObject({ code: "inquiry_not_closed" })
})

test("個人番号の紛れ込みは状態と期間によらず消せる", () => {
  expect(
    InquiryErasureEntity.plan(
      { inquiry_id: inquiryId, basis: "individual_number" },
      { ...closed, status: "new" },
      "2027-01-01",
      null,
    ),
  ).toBeInstanceOf(InquiryErasureEntity)
})

test("日数は暦の上で足し、月と年をまたぐ", () => {
  expect(InquiryErasureEntity.addDays("2027-01-31", 1)).toBe("2027-02-01")
  expect(InquiryErasureEntity.addDays("2027-12-31", 1)).toBe("2028-01-01")
  expect(InquiryErasureEntity.addDays("2028-02-28", 1)).toBe("2028-02-29")
})
