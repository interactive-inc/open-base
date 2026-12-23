import { z } from "zod"
import { departmentRules } from "@open-base/core/external/organization/lib/department-rules"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/**
 * 部署の台帳の一行に保存する記録の形。保存済みの行を読むための約束なので、入力の規則を変えてもこの形は変えない。
 * `expected_revision` は一つ前の版の番号を表す。
 */
export const departmentRecordSchema = z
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

export type DepartmentRecord = z.infer<typeof departmentRecordSchema>
