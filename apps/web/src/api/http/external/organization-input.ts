import { z } from "zod"
import { corporateNumberRules } from "@open-base/core/external/organization/lib/corporate-number-rules"
import { departmentRules } from "@open-base/core/external/organization/lib/department-rules"
import { externalLinksSchema } from "@open-base/core/lib/validation/external-link.schema"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 社外の組織の一つの版。外部リンクを省くと前の版の外部リンクを引き継ぎ、空の並びを渡すとすべて外す。 */
export const organizationInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  name,
  aliases: z
    .array(name)
    .max(20)
    .refine((items) => new Set(items).size === items.length, "duplicate aliases"),
  links: externalLinksSchema.optional(),
  corporate_number: z
    .string()
    .refine(corporateNumberRules.isCorporateNumber, "invalid corporate number")
    .nullable(),
  status: z.enum(["active", "inactive"]),
  reason,
})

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
  .refine(departmentRules.isWellFormedDepartment, "invalid department periods")

/** 組織か、その中の部署へのメモの一つの版。 */
export const organizationNoteInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  organization_id: id,
  department_id: id.nullable(),
  body: z.string().trim().min(1).max(10000),
  status: z.enum(["active", "retracted"]),
  reason,
})
