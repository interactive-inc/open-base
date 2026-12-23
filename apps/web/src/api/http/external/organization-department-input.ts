import { z } from "zod"
import { DepartmentChangeValue } from "@open-base/core/external/organization/domain/values/department-change.value"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const name = z.string().trim().min(1).max(200)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 組織の部署の一つの版。期間は開始日を含み終了日を含まず、改称と親の付け替えは新しい期間で表す。 */
export const organizationDepartmentInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    organization_id: id,
    periods: z
      .array(
        z.strictObject({
          starts_on: date,
          ends_on: date.nullable(),
          name,
          parent_id: id.nullable(),
        }),
      )
      .min(1)
      .max(100),
    ending: z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("closed") }),
        z.strictObject({ type: z.literal("merged"), into_id: id }),
      ])
      .nullable(),
    reason,
  })
  .refine(DepartmentChangeValue.isWellFormed, "invalid department periods")
