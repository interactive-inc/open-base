import { z } from "zod"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/**
 * 所属の一つの版。期間は開始日を含み終了日を含まず、終わり方は終了日と一緒に指定する。開始日が分からなければ null にする。
 * 終わったことだけが分かるときは、終了日を null にして終わり方だけを指定する。異動には終了日が要る。
 * 部署の名前（department_name）は、登録した部署を指さないときだけ持つ。省くと前の版の名前を引き継ぎ、null を渡すと外す。
 */
export const affiliationInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    person_id: id,
    organization_id: id,
    department_id: id.nullable(),
    department_name: z.string().trim().min(1).nullable().optional(),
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
  .refine(AffiliationChangeValue.hasOneDepartment, "department_name requires a null department_id")
