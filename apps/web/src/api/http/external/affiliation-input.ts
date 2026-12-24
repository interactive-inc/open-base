import { z } from "zod"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 所属の一つの版。期間は開始日を含み終了日を含まず、終わり方は終了日と一緒に指定する。開始日が分からなければ null にする。 */
export const affiliationInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    person_id: id,
    organization_id: id,
    department_id: id.nullable(),
    title: z.string().trim().min(1).max(200).nullable(),
    starts_on: date.nullable(),
    ends_on: date.nullable(),
    ending: z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("left") }),
        z.strictObject({ type: z.literal("transferred"), next_id: id }),
        z.strictObject({ type: z.literal("unknown") }),
      ])
      .nullable(),
    status: z.enum(["active", "voided"]),
    reason,
  })
  .refine(AffiliationChangeValue.isWellFormed, "invalid affiliation period")
